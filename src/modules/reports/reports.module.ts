import { Module } from '@nestjs/common';
import { ContractTemplatesModule } from '../contract-templates/contract-templates.module';
import { PatientsModule } from '../patients/patients.module';
import { ProceduresModule } from '../procedures/procedures.module';
import { AdminReportsController, ReportsController } from './reports.controller';
import { ReportTeethRepository, ReportsRepository } from './reports.repository';
import { ReportsService } from './reports.service';

@Module({
  imports: [PatientsModule, ProceduresModule, ContractTemplatesModule],
  controllers: [ReportsController, AdminReportsController],
  providers: [ReportsRepository, ReportTeethRepository, ReportsService],
  exports: [ReportsRepository, ReportTeethRepository],
})
export class ReportsModule {}
