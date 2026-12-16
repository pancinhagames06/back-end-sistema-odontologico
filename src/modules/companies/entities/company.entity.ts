import { Column, Entity, Index } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';

export enum CompanyStatus {
  Active = 'active',
  Inactive = 'inactive',
}

/**
 * Clínica = empresa (tenant). É a raiz do isolamento: as demais entidades da clínica
 * terão company_id apontando para cá. Por isso esta tabela não tem company_id.
 */
@Entity({ name: 'companies' })
export class Company extends UuidEntity {
  @Column({ name: 'legal_name', type: 'varchar', length: 150 })
  legalName: string;

  @Column({ name: 'trade_name', type: 'varchar', length: 120 })
  tradeName: string;

  /** Sem máscara, em maiúsculas: 14 caracteres (numérico ou alfanumérico). */
  @Index('uq_companies_cnpj', { unique: true })
  @Column({ type: 'char', length: 14 })
  cnpj: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'enum', enum: CompanyStatus, default: CompanyStatus.Active })
  status: CompanyStatus;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
