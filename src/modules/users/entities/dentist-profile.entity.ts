import { Column, Entity, PrimaryColumn } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

/** Dados profissionais do dentista. FK composta (user_id, company_id) -> user_companies (só quem é da clínica). */
@Entity({ name: 'dentist_profiles' })
export class DentistProfile implements TenantOwned {
  @PrimaryColumn({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @Column({ type: 'varchar', length: 30 })
  cro: string;

  @Column({ type: 'varchar', length: 80 })
  specialty: string;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
