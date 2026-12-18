import { Module } from '@nestjs/common';
import { ContractTemplatesModule } from '../contract-templates/contract-templates.module';
import { PatientsModule } from '../patients/patients.module';
import { ProceduresController } from './procedures.controller';
import { ProceduresRepository } from './procedures.repository';
import { ProceduresService } from './procedures.service';

@Module({
  imports: [PatientsModule, ContractTemplatesModule],
  controllers: [ProceduresController],
  providers: [ProceduresRepository, ProceduresService],
  exports: [ProceduresRepository],
})
export class ProceduresModule {}
