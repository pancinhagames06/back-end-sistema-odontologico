import { Module } from '@nestjs/common';
import { PatientsController } from './patients.controller';
import { AnamnesesRepository, PatientAccountsRepository, PatientsRepository } from './patients.repository';
import { PatientsService } from './patients.service';

@Module({
  controllers: [PatientsController],
  providers: [PatientsRepository, AnamnesesRepository, PatientAccountsRepository, PatientsService],
  exports: [PatientsRepository, AnamnesesRepository, PatientAccountsRepository],
})
export class PatientsModule {}
