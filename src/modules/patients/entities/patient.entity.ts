import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

/** Cadastro do paciente NA clínica (ADR-0001). CPF único por clínica (uq_patients_company_cpf). */
@Entity({ name: 'patients' })
export class Patient extends UuidEntity implements TenantOwned {
  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  /** Só dígitos (11). */
  @Column({ type: 'char', length: 11 })
  cpf: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  /** YYYY-MM-DD */
  @Column({ name: 'birth_date', type: 'date', nullable: true })
  birthDate: string | null;

  @Column({ name: 'created_by', type: 'char', length: 36, nullable: true })
  createdBy: string | null;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
