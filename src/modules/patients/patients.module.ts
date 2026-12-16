import { Module } from '@nestjs/common';
import { AnamnesesRepository, PatientAccountsRepository, PatientsRepository } from './patients.repository';

/** Etapa 4: persistência com escopo de clínica. Rotas na Etapa 6. */
@Module({
  providers: [PatientsRepository, AnamnesesRepository, PatientAccountsRepository],
  exports: [PatientsRepository, AnamnesesRepository, PatientAccountsRepository],
})
export class PatientsModule {}
