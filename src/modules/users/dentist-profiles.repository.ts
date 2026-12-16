import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantScopedRepository } from '../../common/tenancy/tenant-scoped.repository';
import { DentistProfile } from './entities/dentist-profile.entity';

@Injectable()
export class DentistProfilesRepository extends TenantScopedRepository<DentistProfile> {
  constructor(dataSource: DataSource) {
    super(dataSource, DentistProfile);
  }
}
