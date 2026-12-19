import { Injectable, Logger } from '@nestjs/common';
import { Brackets, DataSource, In, type SelectQueryBuilder } from 'typeorm';
import { escapeLike } from '../../common/dto/transforms';
import { PageMetaDto } from '../../common/dto/pagination.dto';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { sortTeeth } from '../../common/validators/teeth';
import { AuditService } from '../audit/audit.service';
import { ContractTemplatesRepository } from '../contract-templates/contract-templates.repository';
import { Patient } from '../patients/entities/patient.entity';
import { PatientsRepository } from '../patients/patients.repository';
import { Procedure, ProcedureStatus } from '../procedures/entities/procedure.entity';
import { ProceduresRepository } from '../procedures/procedures.repository';
import { User } from '../users/entities/user.entity';
import type {
  AdminReportListResponseDto,
  CreateReportDto,
  ListAdminReportsQueryDto,
  ListReportsQueryDto,
  ReportDetailDto,
  ReportListResponseDto,
  ReportMetadataDto,
  UpdateReportDto,
} from './dto/report.dto';
import { ReportTooth } from './entities/report-tooth.entity';
import { Report } from './entities/report.entity';
import { invalidProcedure, notAuthor, reportNotFound, reportPatientNotFound } from './reports.errors';
import { ReportTeethRepository, ReportsRepository } from './reports.repository';

/** D14: a categoria é do servidor, conforme o vínculo com procedimento. */
const categoryFor = (procedureId: string | null) => (procedureId ? 'Acompanhamento' : 'Atendimento');

/** Calendário de São Paulo (sem horário de verão desde 2019): YYYY-MM-DD → instante UTC do início do dia. */
const startOfDaySaoPaulo = (date: string) => new Date(`${date}T00:00:00-03:00`);

/**
 * Relatórios (R6–R11, R13). Dentista: qualquer um da clínica lê (R6); só o autor edita e compartilha (R7).
 * Admin: só metadados (R13). Portal do cliente (R12) fica no módulo do portal.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly reports: ReportsRepository,
    private readonly teeth: ReportTeethRepository,
    private readonly patients: PatientsRepository,
    private readonly procedures: ProceduresRepository,
    private readonly contractTemplates: ContractTemplatesRepository,
    private readonly audit: AuditService,
  ) {}

  // ---- Dentista ------------------------------------------------------------------------------

  async list(query: ListReportsQueryDto): Promise<ReportListResponseDto> {
    const qb = this.baseQuery();
    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      qb.andWhere(new Brackets((w) => w.where('r.title LIKE :like', { like }).orWhere('p.name LIKE :like', { like })));
    }
    if (query.patientId) qb.andWhere('r.patient_id = :patientId', { patientId: query.patientId });
    if (query.procedureId) qb.andWhere('r.procedure_id = :procedureId', { procedureId: query.procedureId });
    const [rows, total] = await this.page(qb, query);
    const { userId } = RequestContextStore.require();
    const data = (await this.metadata(rows)).map((m, i) => ({ ...m, isAuthor: rows[i].dentistId === userId }));
    return { data, meta: PageMetaDto.of(query, total) };
  }

  /** Leitura do conteúdo clínico: auditada (D10). */
  async get(id: string, ip: string | null): Promise<ReportDetailDto> {
    const detail = await this.describe(id);
    await this.audit.record({ action: 'report.read', entityType: 'report', entityId: id, ip });
    return detail;
  }

  /** R8, R9, R10: paciente da clínica; dentista, clínica, data, categoria e assinatura vêm do servidor. */
  async create(dto: CreateReportDto, ip: string | null): Promise<ReportDetailDto> {
    const { userId } = RequestContextStore.require();
    if (!(await this.patients.exists({ id: dto.patientId }))) throw reportPatientNotFound();
    const procedureId = dto.procedureId ?? null;
    if (procedureId) await this.assertOpenProcedure(procedureId, dto.patientId);
    const template = await this.contractTemplates.findOne({ dentistId: userId });

    const reportId = await this.dataSource.transaction(async (manager) => {
      const reports = this.reports.withManager(manager);
      const report = await reports.save(
        reports.create({
          patientId: dto.patientId,
          dentistId: userId,
          procedureId,
          title: dto.title,
          category: categoryFor(procedureId),
          assessment: dto.assessment,
          observations: dto.observations ?? null,
          sharedWithPatient: dto.sharedWithPatient,
          contractSignedAt: new Date(),
          contractTemplateName: template?.fileName ?? null,
        }),
      );
      await this.teeth.withManager(manager).replace(report.id, dto.teeth);
      return report.id;
    });

    await this.audit.record({ action: 'report.create', entityType: 'report', entityId: reportId, ip });
    this.logger.log(`Relatório criado: ${reportId}`);
    return this.describe(reportId);
  }

  async update(id: string, dto: UpdateReportDto, ip: string | null): Promise<ReportDetailDto> {
    const { userId } = RequestContextStore.require();
    const report = await this.reports.findById(id);
    if (!report) throw reportNotFound();
    if (report.dentistId !== userId) throw notAuthor();

    const patch: Partial<Report> = {};
    if (dto.title !== undefined && dto.title !== report.title) patch.title = dto.title;
    if (dto.assessment !== undefined && dto.assessment !== report.assessment) patch.assessment = dto.assessment;
    if (dto.observations !== undefined && (dto.observations ?? null) !== report.observations) patch.observations = dto.observations ?? null;
    if (dto.sharedWithPatient !== undefined && dto.sharedWithPatient !== report.sharedWithPatient) {
      patch.sharedWithPatient = dto.sharedWithPatient;
    }
    if (dto.procedureId !== undefined) {
      const next = dto.procedureId ?? null;
      // R10: o vínculo atual continua válido mesmo concluído; um vínculo NOVO precisa estar em andamento.
      if (next !== report.procedureId) {
        if (next) await this.assertOpenProcedure(next, report.patientId);
        patch.procedureId = next;
        patch.category = categoryFor(next);
      }
    }

    const currentTeeth = await this.teethOf([id]);
    const nextTeeth = dto.teeth !== undefined ? sortTeeth(dto.teeth) : undefined;
    const teethChanged = nextTeeth !== undefined && nextTeeth.join() !== (currentTeeth.get(id) ?? []).join();

    if (Object.keys(patch).length === 0 && !teethChanged) return this.describe(id);

    await this.dataSource.transaction(async (manager) => {
      if (Object.keys(patch).length > 0) await this.reports.withManager(manager).updateById(id, patch);
      if (teethChanged) await this.teeth.withManager(manager).replace(id, nextTeeth);
    });
    const sharingChanged = 'sharedWithPatient' in patch;
    const otherChanges = Object.keys(patch).some((k) => k !== 'sharedWithPatient') || teethChanged;
    if (otherChanges) await this.audit.record({ action: 'report.update', entityType: 'report', entityId: id, ip });
    if (sharingChanged) {
      await this.audit.record({
        action: patch.sharedWithPatient ? 'report.share' : 'report.unshare',
        entityType: 'report',
        entityId: id,
        ip,
      });
    }
    return this.describe(id);
  }

  // ---- Admin (R13) ---------------------------------------------------------------------------

  /** Só metadados: título, paciente, dentista, datas, categoria, dentes, compartilhamento e procedimento. */
  async adminList(query: ListAdminReportsQueryDto): Promise<AdminReportListResponseDto> {
    const qb = this.baseQuery();
    if (query.patientId) qb.andWhere('r.patient_id = :patientId', { patientId: query.patientId });
    if (query.dentistId) qb.andWhere('r.dentist_id = :dentistId', { dentistId: query.dentistId });
    if (query.from) qb.andWhere('r.created_at >= :from', { from: startOfDaySaoPaulo(query.from) });
    if (query.to) {
      const next = startOfDaySaoPaulo(query.to);
      next.setUTCDate(next.getUTCDate() + 1);
      qb.andWhere('r.created_at < :to', { to: next });
    }
    if (query.shared) qb.andWhere('r.shared_with_patient = :shared', { shared: query.shared === 'yes' });
    const [rows, total] = await this.page(qb, query);
    return { data: await this.metadata(rows), meta: PageMetaDto.of(query, total) };
  }

  // ---- Apoio ---------------------------------------------------------------------------------

  private baseQuery(): SelectQueryBuilder<Report> {
    const companyId = RequestContextStore.requireCompanyId();
    return this.dataSource
      .createQueryBuilder(Report, 'r')
      .innerJoin(Patient, 'p', 'p.id = r.patient_id AND p.company_id = r.company_id')
      .where('r.company_id = :companyId', { companyId });
  }

  private page(qb: SelectQueryBuilder<Report>, query: { skip: number; pageSize: number }) {
    return qb
      .orderBy('r.created_at', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
  }

  private async assertOpenProcedure(procedureId: string, patientId: string): Promise<void> {
    const procedure = await this.procedures.findById(procedureId);
    if (!procedure || procedure.patientId !== patientId || procedure.status !== ProcedureStatus.InProgress) {
      throw invalidProcedure();
    }
  }

  private async describe(id: string): Promise<ReportDetailDto> {
    const { userId } = RequestContextStore.require();
    const report = await this.reports.findById(id);
    if (!report) throw reportNotFound();
    const [meta] = await this.metadata([report]);
    return {
      ...meta,
      isAuthor: report.dentistId === userId,
      assessment: report.assessment,
      observations: report.observations,
      contract: { signedAt: report.contractSignedAt.toISOString(), templateName: report.contractTemplateName },
    };
  }

  private async teethOf(ids: string[]): Promise<Map<string, string[]>> {
    const rows = ids.length
      ? await this.teeth.find({ where: { reportId: In(ids) }, select: { reportId: true, tooth: true, companyId: true } })
      : ([] as ReportTooth[]);
    const map = new Map<string, string[]>();
    for (const row of rows) map.set(row.reportId, [...(map.get(row.reportId) ?? []), row.tooth]);
    for (const [key, value] of map) map.set(key, sortTeeth(value));
    return map;
  }

  private async metadata(rows: Report[]): Promise<ReportMetadataDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const procedureIds = [...new Set(rows.map((r) => r.procedureId).filter((x): x is string => Boolean(x)))];
    const [patients, dentists, procedures, teeth] = await Promise.all([
      this.patients.find({ where: { id: In([...new Set(rows.map((r) => r.patientId))]) }, select: { id: true, name: true, companyId: true } }),
      this.dataSource.getRepository(User).find({ where: { id: In([...new Set(rows.map((r) => r.dentistId))]) }, select: { id: true, name: true } }),
      procedureIds.length
        ? this.procedures.find({ where: { id: In(procedureIds) }, select: { id: true, title: true, status: true, companyId: true } })
        : ([] as Procedure[]),
      this.teethOf(ids),
    ]);
    const patientName = new Map(patients.map((p) => [p.id, p.name]));
    const dentistName = new Map(dentists.map((d) => [d.id, d.name]));
    const procedureOf = new Map(procedures.map((p) => [p.id, p]));
    return rows.map((r) => {
      const procedure = r.procedureId ? procedureOf.get(r.procedureId) : undefined;
      return {
        id: r.id,
        title: r.title,
        category: r.category,
        patient: { id: r.patientId, name: patientName.get(r.patientId) ?? '' },
        dentist: { id: r.dentistId, name: dentistName.get(r.dentistId) ?? '' },
        procedure: procedure ? { id: procedure.id, title: procedure.title, status: procedure.status } : null,
        teeth: teeth.get(r.id) ?? [],
        sharedWithPatient: r.sharedWithPatient,
        contractSignedAt: r.contractSignedAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  }
}
