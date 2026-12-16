import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { UserCompany } from './user-company.entity';

export enum UserRole {
  Admin = 'admin',
  Dentist = 'dentist',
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
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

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

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt: Date;
}
