import { Column, Entity, PrimaryColumn } from 'typeorm';
import { CreatedAtColumn } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

/**
 * Liga a conta do cliente (users.role = client) a um cadastro de paciente de uma clínica.
 * Uma conta pode ter vários (um por clínica); um cadastro tem no máximo uma conta.
 */
@Entity({ name: 'patient_accounts' })
export class PatientAccount implements TenantOwned {
  @PrimaryColumn({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @PrimaryColumn({ name: 'patient_id', type: 'char', length: 36 })
  patientId: string;

  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @CreatedAtColumn()
  createdAt: Date;
}
