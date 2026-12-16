import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantScopedIdRepository } from '../../common/tenancy/tenant-scoped.repository';
import { ContractTemplate } from './entities/contract-template.entity';

@Injectable()
export class ContractTemplatesRepository extends TenantScopedIdRepository<ContractTemplate> {
  constructor(dataSource: DataSource) {
    super(dataSource, ContractTemplate);
  }
}
