import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantScopedIdRepository, TenantScopedRepository } from '../../common/tenancy/tenant-scoped.repository';
import { Anamnesis } from './entities/anamnesis.entity';
import { PatientAccount } from './entities/patient-account.entity';
import { Patient } from './entities/patient.entity';

@Injectable()
export class PatientsRepository extends TenantScopedIdRepository<Patient> {
  constructor(dataSource: DataSource) {
    super(dataSource, Patient);
  }
}

@Injectable()
export class AnamnesesRepository extends TenantScopedIdRepository<Anamnesis> {
  constructor(dataSource: DataSource) {
    super(dataSource, Anamnesis);
  }

  findByPatient(patientId: string): Promise<Anamnesis | null> {
    return this.findOne({ patientId });
  }
}

@Injectable()
export class PatientAccountsRepository extends TenantScopedRepository<PatientAccount> {
  constructor(dataSource: DataSource) {
    super(dataSource, PatientAccount);
  }
}
