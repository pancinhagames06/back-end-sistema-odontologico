import { Injectable } from '@nestjs/common';
import { Brackets, DataSource, In } from 'typeorm';
import { escapeLike } from '../../common/dto/transforms';
import { PageMetaDto } from '../../common/dto/pagination.dto';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { Patient } from '../patients/entities/patient.entity';
import { patientNotFound } from '../patients/patients.errors';
import { PatientAccountsRepository, PatientsRepository } from '../patients/patients.repository';
import type {
  AdminPatientDto,
  AdminPatientListResponseDto,
  CreateAdminPatientDto,
  CreateAdminPatientResponseDto,
  CreatePatientAccessDto,
  CreatePatientAccessResponseDto,
  ListAdminPatientsQueryDto,
} from './dto/admin-patient.dto';
import { UserRole } from './entities/user.entity';
import { UsersService } from './users.service';

const CPF_LIKE = /^[\d.\-\s]+$/;

/** "12345678909" → "***.456.789-**": dá para conferir o paciente sem expor o CPF inteiro. */
export function maskCpf(cpf: string): string {
  return /^\d{11}$/.test(cpf) ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : '***';
}

/**
 * Pacientes vistos pela recepção/admin (D20): só para saber se o paciente já está cadastrado e se tem acesso.
 * Nada de e-mail, telefone, nascimento, anamnese ou relatórios. A clínica vem do contexto, como sempre.
 */
@Injectable()
export class AdminPatientsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly patients: PatientsRepository,
    private readonly patientAccounts: PatientAccountsRepository,
    private readonly users: UsersService,
  ) {}

  async list(query: ListAdminPatientsQueryDto): Promise<AdminPatientListResponseDto> {
    const companyId = RequestContextStore.requireCompanyId();
    const qb = this.dataSource
      .createQueryBuilder(Patient, 'p')
      .select(['p.id', 'p.companyId', 'p.name', 'p.cpf', 'p.createdAt'])
      .where('p.company_id = :companyId', { companyId });

    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      const digits = query.q.replace(/\D/g, '');
      qb.andWhere(
        new Brackets((w) => {
          w.where('p.name LIKE :like', { like });
          if (CPF_LIKE.test(query.q!) && digits) w.orWhere('p.cpf LIKE :cpf', { cpf: `%${digits}%` });
        }),
      );
    }
    const hasAccount = 'EXISTS (SELECT 1 FROM patient_accounts pa WHERE pa.patient_id = p.id AND pa.company_id = p.company_id)';
    if (query.access === 'with') qb.andWhere(hasAccount);
    if (query.access === 'without') qb.andWhere(`NOT ${hasAccount}`);

    const [rows, total] = await qb
      .orderBy('p.name', 'ASC')
      .addOrderBy('p.id', 'ASC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();

    const withAccess = await this.withAccess(rows.map((p) => p.id));
    return { data: rows.map((p) => toAdminPatient(p, withAccess.has(p.id))), meta: PageMetaDto.of(query, total) };
  }

  /**
   * Cadastra o paciente e a conta de acesso dele (D20/D21), pelo mesmo caminho do cliente em POST /users:
   * CPF já com conta em outra clínica → a conta é só ligada (D18). A resposta tem só os dados mínimos.
   */
  async create(dto: CreateAdminPatientDto, ip: string | null): Promise<CreateAdminPatientResponseDto> {
    const result = await this.users.create({ ...dto, role: UserRole.Client }, ip);
    const patient = await this.patients.findById(result.user.client!.patientId);
    return { patient: toAdminPatient(patient!, true), linkedExistingAccount: result.linkedExistingAccount };
  }

  /**
   * Cria a conta de acesso de um paciente já cadastrado na clínica (ex.: cadastrado antes do novo fluxo).
   * Usa os dados do próprio cadastro; o admin só define a senha inicial (e, se preciso, outro e-mail de login).
   * Mesmo caminho e mesmas regras do cadastro de cliente (D18).
   */
  async createAccess(patientId: string, dto: CreatePatientAccessDto, ip: string | null): Promise<CreatePatientAccessResponseDto> {
    const patient = await this.patients.findById(patientId);
    if (!patient) throw patientNotFound();
    const result = await this.users.create(
      {
        role: UserRole.Client,
        name: patient.name,
        email: dto.email ?? patient.email,
        cpf: patient.cpf,
        phone: patient.phone,
        birthDate: patient.birthDate,
        password: dto.password,
      },
      ip,
    );
    return { patient: toAdminPatient(patient, true), linkedExistingAccount: result.linkedExistingAccount };
  }

  private async withAccess(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const links = await this.patientAccounts.find({ where: { patientId: In(ids) }, select: { patientId: true, companyId: true } });
    return new Set(links.map((l) => l.patientId));
  }
}

function toAdminPatient(p: Patient, hasAccess: boolean): AdminPatientDto {
  return { id: p.id, name: p.name, cpfMasked: maskCpf(p.cpf), hasAccess, createdAt: p.createdAt.toISOString() };
}
