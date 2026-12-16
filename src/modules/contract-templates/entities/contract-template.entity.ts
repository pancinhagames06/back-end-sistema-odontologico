import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UpdatedAtColumn, UuidEntity } from '../../../common/database/base-columns';
import type { TenantOwned } from '../../../common/tenancy/tenant-owned';

/** Metadados do PDF do contrato padrão de um dentista (um por dentista). O arquivo fica no FileStorage. */
@Entity({ name: 'contract_templates' })
export class ContractTemplate extends UuidEntity implements TenantOwned {
  @Column({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @Column({ name: 'dentist_id', type: 'char', length: 36 })
  dentistId: string;

  @Column({ name: 'file_name', type: 'varchar', length: 255 })
  fileName: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 100 })
  mimeType: string;

  @Column({ name: 'size_bytes', type: 'int', unsigned: true })
  sizeBytes: number;

  /** Chave interna no armazenamento. Nunca sai na API. */
  @Column({ name: 'storage_key', type: 'varchar', length: 255 })
  storageKey: string;

  @CreatedAtColumn()
  createdAt: Date;

  @UpdatedAtColumn()
  updatedAt: Date;
}
