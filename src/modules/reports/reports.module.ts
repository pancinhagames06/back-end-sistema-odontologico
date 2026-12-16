import { Module } from '@nestjs/common';
import { ReportTeethRepository, ReportsRepository } from './reports.repository';

@Module({ providers: [ReportsRepository, ReportTeethRepository], exports: [ReportsRepository, ReportTeethRepository] })
export class ReportsModule {}
