import { Injectable, Logger } from '@nestjs/common';
import { DataSource, In, QueryFailedError, type EntityManager } from 'typeorm';
import { PasswordHasher } from '../../common/security/password-hasher.service';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { AuditService } from '../audit/audit.service';
import { PatientAccount } from '../patients/entities/patient-account.entity';
import { Patient } from '../patients/entities/patient.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { newEmailTaken, personalDataNotFound, sameEmail, samePassword, wrongCurrentPassword, wrongPassword } from './account.errors';
import { SessionsService } from '../auth/sessions.service';
import type {
  ChangeEmailDto,
  ChangePasswordDto,
  EmailResponseDto,
  PersonalDataResponseDto,
  ProfileResponseDto,
  UpdatePersonalDataDto,
  UpdateProfileDto,
} from './dto/account.dto';

/**
 * Conta do próprio usuário (/me). Sempre o usuário do token: nenhum id vem do cliente HTTP.
 *
 * Dados pessoais do paciente (D19): só ele altera, e a alteração vale para a conta e para TODOS os cadastros de
 * paciente ligados a ela (uma clínica pode atender o mesmo paciente que outra, D1/D4). É uma exceção de escopo como
 * a do portal (ADR-0002): o alcance é definido por patient_accounts.user_id = usuário do token, nunca por clínica.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly passwordHasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly sessions: SessionsService,
  ) {}

  async getPersonalData(): Promise<PersonalDataResponseDto> {
    const { userId } = RequestContextStore.require();
    return this.describe(this.dataSource.manager, userId);
  }

  async updatePersonalData(dto: UpdatePersonalDataDto, ip: string | null): Promise<PersonalDataResponseDto> {
    const { userId } = RequestContextStore.require();
    const changed = await this.dataSource.transaction(async (manager) => {
      const user = await manager.findOneOrFail(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
      const patients = await this.linkedPatients(manager, userId);

      const patientPatch: Partial<Pick<Patient, 'name' | 'phone' | 'birthDate'>> = {};
      if (dto.name !== undefined) patientPatch.name = dto.name;
      if (dto.phone !== undefined) patientPatch.phone = dto.phone ?? null;
      if (dto.birthDate !== undefined) patientPatch.birthDate = dto.birthDate ?? null;

      const accountChanges = dto.name !== undefined && dto.name !== user.name;
      const recordChanges = patients.some((p) =>
        Object.entries(patientPatch).some(([key, value]) => p[key as keyof typeof patientPatch] !== value),
      );
      if (!accountChanges && !recordChanges) return false;

      if (accountChanges) await manager.update(User, { id: userId }, { name: dto.name });
      if (Object.keys(patientPatch).length > 0) {
        await manager.update(Patient, { id: In(patients.map((p) => p.id)) }, patientPatch);
      }
      return true;
    });

    if (changed) {
      await this.audit.record({ action: 'account.personal_data_update', entityType: 'user', entityId: userId, ip });
      this.logger.log(`Dados pessoais atualizados pelo próprio paciente: ${userId}`);
    }
    return this.getPersonalData();
  }

  /** Troca o e-mail de acesso (qualquer perfil), confirmando a senha. Cliente: o e-mail dos cadastros acompanha. */
  async changeEmail(dto: ChangeEmailDto, ip: string | null): Promise<EmailResponseDto> {
    const { userId, role } = RequestContextStore.require();
    const user = await this.dataSource
      .getRepository(User)
      .findOneOrFail({ where: { id: userId }, select: { id: true, email: true, passwordHash: true } });
    if (!(await this.passwordHasher.verify(user.passwordHash, dto.password))) throw wrongPassword();
    if (dto.newEmail === user.email) throw sameEmail();

    try {
      await this.dataSource.transaction(async (manager) => {
        if (await manager.exists(User, { where: { email: dto.newEmail } })) throw newEmailTaken();
        await manager.update(User, { id: userId }, { email: dto.newEmail });
        if (role === UserRole.Client) {
          const ids = (await this.linkedPatients(manager, userId)).map((p) => p.id);
          await manager.update(Patient, { id: In(ids) }, { email: dto.newEmail });
        }
      });
    } catch (error) {
      const driverError = error instanceof QueryFailedError ? (error.driverError as { code?: string }) : undefined;
      if (driverError?.code === 'ER_DUP_ENTRY') throw newEmailTaken();
      throw error;
    }

    await this.audit.record({ action: 'account.email_change', entityType: 'user', entityId: userId, ip });
    return { email: dto.newEmail };
  }

  async getProfile(): Promise<ProfileResponseDto> {
    const { userId } = RequestContextStore.require();
    const user = await this.dataSource
      .getRepository(User)
      .findOneOrFail({ where: { id: userId }, select: { id: true, name: true, email: true, photoUpdatedAt: true } });
    return { name: user.name, email: user.email, photoUpdatedAt: user.photoUpdatedAt?.toISOString() ?? null };
  }

  /** Nome da própria conta, qualquer perfil. Paciente: vai também para os cadastros das clínicas (D19). */
  async updateProfile(dto: UpdateProfileDto, ip: string | null): Promise<ProfileResponseDto> {
    const { userId, role } = RequestContextStore.require();
    if (role === UserRole.Client) {
      await this.updatePersonalData({ name: dto.name }, ip);
      return this.getProfile();
    }
    const user = await this.dataSource.getRepository(User).findOneOrFail({ where: { id: userId }, select: { id: true, name: true } });
    if (user.name !== dto.name) {
      await this.dataSource.getRepository(User).update({ id: userId }, { name: dto.name });
      await this.audit.record({ action: 'account.profile_update', entityType: 'user', entityId: userId, ip });
    }
    return this.getProfile();
  }

  /**
   * Troca a senha confirmando a atual. As OUTRAS sessões caem (quem tinha a senha antiga sai dos outros aparelhos);
   * a sessão de quem trocou continua.
   */
  async changePassword(dto: ChangePasswordDto, ip: string | null): Promise<void> {
    const { userId, sessionId } = RequestContextStore.require();
    const user = await this.dataSource
      .getRepository(User)
      .findOneOrFail({ where: { id: userId }, select: { id: true, passwordHash: true } });
    if (!(await this.passwordHasher.verify(user.passwordHash, dto.currentPassword))) throw wrongCurrentPassword();
    if (dto.newPassword === dto.currentPassword) throw samePassword();

    const passwordHash = await this.passwordHasher.hash(dto.newPassword);
    await this.dataSource.getRepository(User).update({ id: userId }, { passwordHash });
    const revoked = await this.sessions.revokeOthers(userId, sessionId, 'password_change');
    await this.audit.record({ action: 'account.password_change', entityType: 'user', entityId: userId, ip });
    this.logger.log(`Senha trocada pelo próprio usuário ${userId}; ${revoked} outra(s) sessão(ões) encerrada(s)`);
  }

  /** Cadastros de paciente ligados à conta, em qualquer clínica (travados para atualização). */
  private async linkedPatients(manager: EntityManager, userId: string): Promise<Patient[]> {
    const links = await manager.find(PatientAccount, { where: { userId }, select: { patientId: true, companyId: true } });
    if (links.length === 0) throw personalDataNotFound();
    return manager.find(Patient, { where: { id: In(links.map((l) => l.patientId)) }, lock: { mode: 'pessimistic_write' } });
  }

  private async describe(manager: EntityManager, userId: string): Promise<PersonalDataResponseDto> {
    const user = await manager.findOneOrFail(User, { where: { id: userId }, select: { id: true, name: true, email: true } });
    const links = await manager.find(PatientAccount, { where: { userId }, select: { patientId: true, companyId: true } });
    if (links.length === 0) throw personalDataNotFound();
    // Antes da primeira edição pelo paciente, os cadastros das clínicas podem diferir: vale o mais recente.
    const [latest] = await manager.find(Patient, {
      where: { id: In(links.map((l) => l.patientId)) },
      order: { updatedAt: 'DESC' },
      take: 1,
    });
    return {
      name: user.name,
      email: user.email,
      cpf: latest.cpf,
      phone: latest.phone,
      birthDate: latest.birthDate,
      clinics: links.length,
    };
  }
}
