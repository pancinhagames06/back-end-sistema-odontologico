import { Column, Entity, Index, OneToMany } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';
import { UserCompany } from './user-company.entity';

export enum UserRole {
  Admin = 'admin',
  Dentist = 'dentist',
  /** Recepção (D21): busca e cadastra pacientes, cria o acesso deles e vê metadados de relatórios. */
  Receptionist = 'receptionist',
  Client = 'client',
}

export enum UserStatus {
  Active = 'active',
  Inactive = 'inactive',
}

/**
 * Conta de acesso. O e-mail é único em todo o sistema (login por e-mail).
 * Admin e dentista pertencem a clínicas via user_companies; o cliente não tem clínica
 * (o escopo dele é o próprio cadastro de paciente — ver docs/multi-tenancy.md).
 */
@Entity({ name: 'users' })
export class User extends UuidEntity {
  @Column({ type: 'varchar', length: 120 })
  name: string;

  /** Guardado em minúsculas e sem espaços nas pontas. */
  @Index('uq_users_email', { unique: true })
  @Column({ type: 'varchar', length: 254 })
  email: string;

  /** Nunca sai do banco por padrão (select: false) e nunca vai para respostas da API. */
  @Column({ name: 'password_hash', type: 'varchar', length: 255, select: false })
  passwordHash: string;

  @Column({ type: 'enum', enum: UserRole })
  role: UserRole;

  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.Active })
  status: UserStatus;

  @OneToMany(() => UserCompany, (membership) => membership.user)
  memberships: UserCompany[];

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
