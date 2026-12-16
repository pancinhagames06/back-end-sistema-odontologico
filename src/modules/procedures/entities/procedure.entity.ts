import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

export enum ProcedureStatus {
  InProgress = 'in_progress',
  Completed = 'completed',
}

/** Tratamento com vários acompanhamentos. O contrato é assinado na criação (contract_signed_at obrigatório). */
@Entity({ name: 'procedures' })
export class Procedure extends UuidEntity implements TenantOwned {
  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @Column({ name: 'patient_id', type: 'char', length: 36 })
  patientId: string;

  /** Dentista responsável (users.id); FK composta garante que é da clínica. */
  @Column({ name: 'dentist_id', type: 'char', length: 36 })
  dentistId: string;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'enum', enum: ProcedureStatus, default: ProcedureStatus.InProgress })
  status: ProcedureStatus;

  @Column({ name: 'completed_at', type: 'datetime', precision: 3, nullable: true })
  completedAt: Date | null;

  @Column({ name: 'contract_signed_at', type: 'datetime', precision: 3 })
  contractSignedAt: Date;

  @Column({ name: 'contract_template_name', type: 'varchar', length: 255, nullable: true })
  contractTemplateName: string | null;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
