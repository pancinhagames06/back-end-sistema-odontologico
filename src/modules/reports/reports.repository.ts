import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantScopedIdRepository, TenantScopedRepository } from '../../common/tenancy/tenant-scoped.repository';
import { ReportTooth } from './entities/report-tooth.entity';
import { Report } from './entities/report.entity';

@Injectable()
export class ReportsRepository extends TenantScopedIdRepository<Report> {
  constructor(dataSource: DataSource) {
    super(dataSource, Report);
  }
}

@Injectable()
export class ReportTeethRepository extends TenantScopedRepository<ReportTooth> {
  constructor(dataSource: DataSource) {
    super(dataSource, ReportTooth);
  }

  /** Troca a lista de dentes do relatório (na clínica do contexto). Use dentro de uma transação. */
  async replace(reportId: string, teeth: readonly string[]): Promise<void> {
    await this.repository.delete({ reportId, companyId: this.companyId });
    for (const tooth of [...new Set(teeth)]) {
      await this.save(this.create({ reportId, tooth }));
    }
  }
}
