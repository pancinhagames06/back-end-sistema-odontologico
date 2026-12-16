import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

/**
 * Relatório de atendimento. procedure_id NULL = consulta avulsa. A FK composta
 * (company_id, patient_id, procedure_id) garante que o procedimento é do mesmo paciente e da mesma clínica.
 */
@Entity({ name: 'reports' })
export class Report extends UuidEntity implements TenantOwned {
  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @Column({ name: 'patient_id', type: 'char', length: 36 })
  patientId: string;

  @Column({ name: 'dentist_id', type: 'char', length: 36 })
  dentistId: string;

  @Column({ name: 'procedure_id', type: 'char', length: 36, nullable: true })
  procedureId: string | null;

  @Column({ type: 'varchar', length: 120 })
  title: string;

  /** Definida pelo servidor (D14): "Atendimento" ou "Acompanhamento". */
  @Column({ type: 'varchar', length: 40 })
  category: string;

  @Column({ type: 'text' })
  assessment: string;

  @Column({ type: 'text', nullable: true })
  observations: string | null;

  @Column({ name: 'shared_with_patient', type: 'boolean', default: false })
  sharedWithPatient: boolean;

  @Column({ name: 'contract_signed_at', type: 'datetime', precision: 3 })
  contractSignedAt: Date;

  @Column({ name: 'contract_template_name', type: 'varchar', length: 255, nullable: true })
  contractTemplateName: string | null;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
