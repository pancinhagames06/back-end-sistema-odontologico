import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

/** Dente (FDI 11–48) associado a um relatório. */
@Entity({ name: 'report_teeth' })
export class ReportTooth implements TenantOwned {
  @PrimaryColumn({ name: 'report_id', type: 'char', length: 36 })
  reportId: string;

  @PrimaryColumn({ type: 'char', length: 2 })
  tooth: string;

  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;
}
