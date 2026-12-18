import { Injectable, Logger } from '@nestjs/common';
import { Brackets, DataSource, QueryFailedError, type EntityManager, type SelectQueryBuilder } from 'typeorm';
import { escapeLike } from '../../common/dto/transforms';
import { PageMetaDto } from '../../common/dto/pagination.dto';
import { PasswordHasher } from '../../common/security/password-hasher.service';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { AuditService } from '../audit/audit.service';
import { SessionsService } from '../auth/sessions.service';
import { PatientAccount } from '../patients/entities/patient-account.entity';
import { Patient } from '../patients/entities/patient.entity';
import { PatientAccountsRepository, PatientsRepository } from '../patients/patients.repository';
import { DentistProfilesRepository } from './dentist-profiles.repository';
import type { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './dto/user-input.dto';
import type { CreateUserResponseDto, UserDetailDto, UserListResponseDto, UserSummaryDto } from './dto/user-response.dto';
import { UserCompany } from './entities/user-company.entity';
import { User, UserRole, UserStatus } from './entities/user.entity';
import {
  cannotDeactivateSelf,
  clientAccountShared,
  fieldNotForRole,
  patientCpfTaken,
  patientHasAccount,
  userEmailTaken,
  userNotFound,
} from './users.errors';

const DENTIST_FIELDS = ['cro', 'specialty'] as const;
const CLIENT_FIELDS = ['cpf', 'phone'] as const;

/**
 * Administração de usuários da clínica (R19, R20). Só o admin chega aqui (@Roles no controller).
 *
 * `users` não tem company_id (o e-mail é global). O escopo da clínica vem de:
 * - admin/dentista: vínculo em user_companies com a clínica do contexto;
 * - cliente: vínculo em patient_accounts com um cadastro de paciente da clínica do contexto.
 * Usuário fora desse escopo responde 404, como qualquer registro de outra clínica.
 */
@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly passwordHasher: PasswordHasher,
    private readonly patients: PatientsRepository,
    private readonly patientAccounts: PatientAccountsRepository,
    private readonly dentistProfiles: DentistProfilesRepository,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQueryDto): Promise<UserListResponseDto> {
    const qb = this.scopedQuery(this.dataSource.manager);
    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      // Collation utf8mb4_0900_ai_ci: compara sem diferenciar maiúsculas nem acentos (como a busca do front).
      qb.andWhere(new Brackets((w) => w.where('u.name LIKE :like', { like }).orWhere('u.email LIKE :like', { like })));
    }
    if (query.role) qb.andWhere('u.role = :role', { role: query.role });
    if (query.status) qb.andWhere('u.status = :status', { status: query.status });

    const [users, total] = await qb
      .orderBy('u.name', 'ASC')
      .addOrderBy('u.id', 'ASC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return { data: users.map(toSummary), meta: PageMetaDto.of(query, total) };
  }

  async get(id: string): Promise<UserDetailDto> {
    const user = await this.findInScope(id);
    return this.describe(user);
  }

  async create(dto: CreateUserDto, ip: string | null): Promise<CreateUserResponseDto> {
    const companyId = RequestContextStore.requireCompanyId();
    // Hash fora da transação: é a parte lenta e não depende do banco.
    const passwordHash = await this.passwordHasher.hash(dto.password);

    try {
      const { userId, linked } = await this.dataSource.transaction(async (manager) => {
        if (dto.role === UserRole.Client) return this.createClient(manager, dto, passwordHash);

        if (await manager.exists(User, { where: { email: dto.email } })) throw userEmailTaken();
        const user = await manager.save(
          manager.create(User, { name: dto.name, email: dto.email, passwordHash, role: dto.role, status: UserStatus.Active }),
        );
        await manager.insert(UserCompany, { userId: user.id, companyId });
        if (dto.role === UserRole.Dentist) {
          await this.dentistProfiles
            .withManager(manager)
            .save(this.dentistProfiles.create({ userId: user.id, cro: dto.cro!, specialty: dto.specialty! }));
        }
        return { userId: user.id, linked: false };
      });

      await this.audit.record({ action: linked ? 'user.link_account' : 'user.create', entityType: 'user', entityId: userId, ip });
      this.logger.log(`Usuário ${linked ? 'vinculado' : 'criado'}: ${userId}`);
      return { user: await this.get(userId), linkedExistingAccount: linked };
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  async update(id: string, dto: UpdateUserDto, ip: string | null): Promise<UserDetailDto> {
    const user = await this.findInScope(id);
    rejectFieldsOfOtherRoles(user.role, dto);

    try {
      await this.dataSource.transaction(async (manager) => {
        const accountPatch: Partial<Pick<User, 'name' | 'email'>> = {};
        if (dto.name !== undefined && dto.name !== user.name) accountPatch.name = dto.name;
        if (dto.email !== undefined && dto.email !== user.email) accountPatch.email = dto.email;

        if (user.role === UserRole.Client) {
          const { account, shared } = await this.clientLink(user.id, manager);
          if (shared && Object.keys(accountPatch).length > 0) throw clientAccountShared();
          const patientPatch: Partial<Pick<Patient, 'name' | 'email' | 'cpf' | 'phone'>> = { ...accountPatch };
          if (dto.cpf !== undefined) patientPatch.cpf = dto.cpf;
          if (dto.phone !== undefined) patientPatch.phone = dto.phone;
          if (Object.keys(patientPatch).length > 0) {
            if (patientPatch.cpf) {
              const other = await this.patients.withManager(manager).findOne({ cpf: patientPatch.cpf });
              if (other && other.id !== account.patientId) throw patientCpfTaken();
            }
            await this.patients.withManager(manager).updateById(account.patientId, patientPatch);
          }
        }

        if (user.role === UserRole.Dentist && (dto.cro !== undefined || dto.specialty !== undefined)) {
          await this.dentistProfiles.withManager(manager).update(
            { userId: user.id },
            { ...(dto.cro !== undefined ? { cro: dto.cro } : {}), ...(dto.specialty !== undefined ? { specialty: dto.specialty } : {}) },
          );
        }

        if (accountPatch.email && (await manager.exists(User, { where: { email: accountPatch.email } }))) {
          throw userEmailTaken();
        }
        if (Object.keys(accountPatch).length > 0) await manager.update(User, { id: user.id }, accountPatch);
      });
    } catch (error) {
      throw mapUniqueViolation(error);
    }

    await this.audit.record({ action: 'user.update', entityType: 'user', entityId: user.id, ip });
    return this.get(user.id);
  }

  async setStatus(id: string, status: UserStatus, ip: string | null): Promise<UserDetailDto> {
    const ctx = RequestContextStore.require();
    const user = await this.findInScope(id);
    if (user.status === status) return this.describe(user); // nada muda; resposta idempotente
    if (user.id === ctx.userId && status === UserStatus.Inactive) throw cannotDeactivateSelf();
    if (user.role === UserRole.Client && (await this.clientLink(user.id)).shared) throw clientAccountShared();

    await this.dataSource.getRepository(User).update({ id: user.id }, { status });
    // O guard já recusa conta desativada; encerrar as sessões apaga também os refresh tokens.
    if (status === UserStatus.Inactive) await this.sessions.revokeAllForUser(user.id, 'deactivated');

    await this.audit.record({
      action: status === UserStatus.Inactive ? 'user.deactivate' : 'user.activate',
      entityType: 'user',
      entityId: user.id,
      ip,
    });
    return this.get(user.id);
  }

  /**
   * Conta de cliente (D3/D4): o vínculo é pelo CPF do cadastro de paciente NESTA clínica.
   * - CPF já cadastrado pelo dentista: a conta é ligada a esse cadastro (o cadastro não é alterado);
   * - CPF novo: o cadastro do paciente é criado junto, como faz o front hoje;
   * - e-mail de cliente que já tem conta em outra clínica: a conta existente é ligada a este cadastro,
   *   só se o CPF for o mesmo de um cadastro dela (senão "e-mail já cadastrado", sem dar detalhes).
   */
  private async createClient(manager: EntityManager, dto: CreateUserDto, passwordHash: string) {
    const ctx = RequestContextStore.require();
    const patients = this.patients.withManager(manager);
    const accounts = this.patientAccounts.withManager(manager);

    const existingPatient = await patients.findOne({ cpf: dto.cpf! });
    if (existingPatient && (await accounts.exists({ patientId: existingPatient.id }))) throw patientHasAccount();

    const existingUser = await manager.findOne(User, { where: { email: dto.email } });
    let userId: string;
    let linked = false;
    if (existingUser) {
      if (existingUser.role !== UserRole.Client || !(await this.accountHasCpf(manager, existingUser.id, dto.cpf!))) {
        throw userEmailTaken();
      }
      userId = existingUser.id;
      linked = true;
    } else {
      const user = await manager.save(
        manager.create(User, { name: dto.name, email: dto.email, passwordHash, role: UserRole.Client, status: UserStatus.Active }),
      );
      userId = user.id;
    }

    const patient =
      existingPatient ??
      (await patients.save(
        patients.create({ name: dto.name, email: dto.email, cpf: dto.cpf!, phone: dto.phone ?? null, createdBy: ctx.userId }),
      ));
    await accounts.save(accounts.create({ userId, patientId: patient.id }));
    return { userId, linked };
  }

  /** A conta de cliente tem algum cadastro (em qualquer clínica) com este CPF? Só responde sim/não. */
  private async accountHasCpf(manager: EntityManager, userId: string, cpf: string): Promise<boolean> {
    const row = await manager
      .createQueryBuilder(PatientAccount, 'pa')
      .innerJoin(Patient, 'p', 'p.id = pa.patient_id AND p.company_id = pa.company_id')
      .where('pa.user_id = :userId AND p.cpf = :cpf', { userId, cpf })
      .getExists();
    return row;
  }

  /** Vínculo da conta de cliente com esta clínica e se ela também é usada por outra. */
  private async clientLink(userId: string, manager: EntityManager = this.dataSource.manager) {
    const account = await this.patientAccounts.withManager(manager).findOne({ userId });
    if (!account) throw userNotFound();
    // Conta apenas os vínculos (não lê nada da outra clínica).
    const links = await manager.count(PatientAccount, { where: { userId } });
    return { account, shared: links > 1 };
  }

  /** Usuário no escopo da clínica do contexto, ou 404. */
  private async findInScope(id: string): Promise<User> {
    const user = await this.scopedQuery(this.dataSource.manager).andWhere('u.id = :id', { id }).getOne();
    if (!user) throw userNotFound();
    return user;
  }

  private scopedQuery(manager: EntityManager): SelectQueryBuilder<User> {
    const companyId = RequestContextStore.requireCompanyId();
    return manager
      .createQueryBuilder(User, 'u')
      .where(
        new Brackets((w) =>
          w
            .where('EXISTS (SELECT 1 FROM user_companies uc WHERE uc.user_id = u.id AND uc.company_id = :companyId)')
            .orWhere('EXISTS (SELECT 1 FROM patient_accounts pa WHERE pa.user_id = u.id AND pa.company_id = :companyId)'),
        ),
        { companyId },
      );
  }

  private async describe(user: User): Promise<UserDetailDto> {
    const detail: UserDetailDto = { ...toSummary(user), updatedAt: user.updatedAt.toISOString(), dentist: null, client: null };
    if (user.role === UserRole.Dentist) {
      const profile = await this.dentistProfiles.findOne({ userId: user.id });
      detail.dentist = profile ? { cro: profile.cro, specialty: profile.specialty } : null;
    }
    if (user.role === UserRole.Client) {
      const { account, shared } = await this.clientLink(user.id);
      const patient = await this.patients.findById(account.patientId);
      detail.client = { patientId: account.patientId, cpf: patient!.cpf, phone: patient!.phone, accountShared: shared };
    }
    return detail;
  }
}

function toSummary(user: User): UserSummaryDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
  };
}

function rejectFieldsOfOtherRoles(role: UserRole, dto: UpdateUserDto): void {
  const allowed: readonly string[] =
    role === UserRole.Dentist ? DENTIST_FIELDS : role === UserRole.Client ? CLIENT_FIELDS : [];
  const invalid = [...DENTIST_FIELDS, ...CLIENT_FIELDS].filter(
    (field) => dto[field] !== undefined && !allowed.includes(field),
  );
  if (invalid.length > 0) throw fieldNotForRole(invalid);
}

/** Requisições simultâneas podem passar pela checagem: o índice UNIQUE decide e vira 409. */
function mapUniqueViolation(error: unknown): unknown {
  if (error instanceof QueryFailedError) {
    const driverError = error.driverError as { code?: string; sqlMessage?: string } | undefined;
    if (driverError?.code === 'ER_DUP_ENTRY') {
      if (driverError.sqlMessage?.includes('uq_users_email')) return userEmailTaken();
      if (driverError.sqlMessage?.includes('uq_patients_company_cpf')) return patientCpfTaken();
      if (driverError.sqlMessage?.includes('uq_patient_accounts_patient')) return patientHasAccount();
    }
  }
  return error;
}
