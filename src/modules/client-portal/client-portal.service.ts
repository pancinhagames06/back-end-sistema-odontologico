import { Injectable } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import { DataSource, In, type SelectQueryBuilder } from 'typeorm';
import { AppException } from '../../common/filters/app.exception';
import { PageMetaDto } from '../../common/dto/pagination.dto';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { sortTeeth } from '../../common/validators/teeth';
import { AuditService } from '../audit/audit.service';
import { Company } from '../companies/entities/company.entity';
import { Procedure } from '../procedures/entities/procedure.entity';
import { ReportTooth } from '../reports/entities/report-tooth.entity';
import { Report } from '../reports/entities/report.entity';
import { DentistProfile } from '../users/entities/dentist-profile.entity';
import { User } from '../users/entities/user.entity';
import type {
  ListPortalReportsQueryDto,
  PortalDentistListDto,
  PortalReportDetailDto,
  PortalReportListResponseDto,
  PortalReportSummaryDto,
} from './dto/portal.dto';

/** Resposta única para "não existe", "de outro paciente" e "não compartilhado" (R12). */
const notFound = () => new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Relatório não encontrado.');
const startOfDaySaoPaulo = (date: string) => new Date(`${date}T00:00:00-03:00`);

/**
 * Portal do cliente (R12, ADR-0002): a única leitura entre clínicas do sistema.
 * O alcance é a lista de cadastros de paciente da conta (patientIds, resolvida no servidor a cada requisição),
 * nunca um company_id nem um id enviado pelo cliente. Só relatórios COMPARTILHADOS; nada de anamnese.
 * Toda consulta do portal passa por `visibleReports()`.
 */
@Injectable()
export class ClientPortalService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListPortalReportsQueryDto): Promise<PortalReportListResponseDto> {
    const qb = this.visibleReports();
    if (!qb) return { data: [], meta: PageMetaDto.of(query, 0) };
    if (query.dentistId) qb.andWhere('r.dentist_id = :dentistId', { dentistId: query.dentistId });
    if (query.from) qb.andWhere('r.created_at >= :from', { from: startOfDaySaoPaulo(query.from) });
    if (query.to) {
      const next = startOfDaySaoPaulo(query.to);
      next.setUTCDate(next.getUTCDate() + 1);
      qb.andWhere('r.created_at < :to', { to: next });
    }
    const [rows, total] = await qb
      .orderBy('r.created_at', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return { data: await this.summaries(rows), meta: PageMetaDto.of(query, total) };
  }

  /** Leitura do conteúdo: auditada na clínica do relatório (D10). */
  async get(id: string, ip: string | null): Promise<PortalReportDetailDto> {
    const qb = this.visibleReports();
    const report = qb ? await qb.andWhere('r.id = :id', { id }).getOne() : null;
    if (!report) throw notFound();
    const [summary] = await this.summaries([report]);
    await this.audit.record({
      action: 'portal.report.read',
      entityType: 'report',
      entityId: report.id,
      ip,
      companyId: report.companyId,
    });
    return { ...summary, assessment: report.assessment, observations: report.observations };
  }

  async dentists(): Promise<PortalDentistListDto> {
    const qb = this.visibleReports();
    if (!qb) return { data: [] };
    const rows = await qb.select(['r.dentistId', 'r.companyId']).distinct(true).getRawMany<{ r_dentist_id: string; r_company_id: string }>();
    const pairs = rows.map((r) => ({ dentistId: r.r_dentist_id, companyId: r.r_company_id }));
    const people = await this.people(pairs);
    const unique = new Map<string, { id: string; name: string; specialty: string | null }>();
    for (const p of pairs) unique.set(p.dentistId, people.get(`${p.dentistId}|${p.companyId}`)!);
    return { data: [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')) };
  }

  /** O único ponto de acesso: relatórios compartilhados dos cadastros da conta. null = a conta não tem cadastros. */
  private visibleReports(): SelectQueryBuilder<Report> | null {
    const { patientIds } = RequestContextStore.require();
    if (patientIds.length === 0) return null;
    return this.dataSource
      .createQueryBuilder(Report, 'r')
      .where('r.patient_id IN (:...patientIds)', { patientIds: [...patientIds] })
      .andWhere('r.shared_with_patient = :shared', { shared: true });
  }

  private async people(pairs: { dentistId: string; companyId: string }[]) {
    const dentistIds = [...new Set(pairs.map((p) => p.dentistId))];
    const [users, profiles] = await Promise.all([
      this.dataSource.getRepository(User).find({ where: { id: In(dentistIds) }, select: { id: true, name: true } }),
      this.dataSource.getRepository(DentistProfile).find({ where: { userId: In(dentistIds) }, select: { userId: true, companyId: true, specialty: true } }),
    ]);
    const name = new Map(users.map((u) => [u.id, u.name]));
    const specialty = new Map(profiles.map((p) => [`${p.userId}|${p.companyId}`, p.specialty]));
    return new Map(
      pairs.map((p) => [
        `${p.dentistId}|${p.companyId}`,
        { id: p.dentistId, name: name.get(p.dentistId) ?? '', specialty: specialty.get(`${p.dentistId}|${p.companyId}`) ?? null },
      ]),
    );
  }

  private async summaries(rows: Report[]): Promise<PortalReportSummaryDto[]> {
    if (rows.length === 0) return [];
    const procedureIds = [...new Set(rows.map((r) => r.procedureId).filter((x): x is string => Boolean(x)))];
    const [companies, people, procedures, teeth] = await Promise.all([
      this.dataSource.getRepository(Company).find({ where: { id: In([...new Set(rows.map((r) => r.companyId))]) }, select: { id: true, tradeName: true } }),
      this.people(rows.map((r) => ({ dentistId: r.dentistId, companyId: r.companyId }))),
      procedureIds.length
        ? this.dataSource.getRepository(Procedure).find({ where: { id: In(procedureIds) }, select: { id: true, title: true, status: true } })
        : ([] as Procedure[]),
      this.dataSource.getRepository(ReportTooth).find({ where: { reportId: In(rows.map((r) => r.id)) }, select: { reportId: true, tooth: true } }),
    ]);
    const clinic = new Map(companies.map((c) => [c.id, c.tradeName]));
    const procedure = new Map(procedures.map((p) => [p.id, p]));
    const teethOf = new Map<string, string[]>();
    for (const t of teeth) teethOf.set(t.reportId, [...(teethOf.get(t.reportId) ?? []), t.tooth]);
    return rows.map((r) => {
      const proc = r.procedureId ? procedure.get(r.procedureId) : undefined;
      return {
        id: r.id,
        title: r.title,
        category: r.category,
        clinic: { id: r.companyId, name: clinic.get(r.companyId) ?? '' },
        dentist: people.get(`${r.dentistId}|${r.companyId}`)!,
        procedure: proc ? { title: proc.title, status: proc.status } : null,
        teeth: sortTeeth(teethOf.get(r.id) ?? []),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  }
}
