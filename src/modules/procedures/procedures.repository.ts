import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantScopedIdRepository } from '../../common/tenancy/tenant-scoped.repository';
import { Procedure } from './entities/procedure.entity';

@Injectable()
export class ProceduresRepository extends TenantScopedIdRepository<Procedure> {
  constructor(dataSource: DataSource) {
    super(dataSource, Procedure);
  }
}
