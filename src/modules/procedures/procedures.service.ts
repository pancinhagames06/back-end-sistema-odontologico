import { Injectable, Logger } from '@nestjs/common';
import { Brackets, DataSource, In } from 'typeorm';
import { escapeLike } from '../../common/dto/transforms';
import { PageMetaDto } from '../../common/dto/pagination.dto';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { AuditService } from '../audit/audit.service';
import { ContractTemplatesRepository } from '../contract-templates/contract-templates.repository';
import { Patient } from '../patients/entities/patient.entity';
import { PatientsRepository } from '../patients/patients.repository';
import { Report } from '../reports/entities/report.entity';
import { User } from '../users/entities/user.entity';
import type {
  CreateProcedureDto,
  ListProceduresQueryDto,
  ProcedureDetailDto,
  ProcedureListResponseDto,
  ProcedureSummaryDto,
  UpdateProcedureDto,
} from './dto/procedure.dto';
import { Procedure, ProcedureStatus } from './entities/procedure.entity';
import { notResponsible, procedureNotFound, procedurePatientNotFound } from './procedures.errors';
import { ProceduresRepository } from './procedures.repository';

/**
 * Procedimentos (R14–R17): tratamento com vários acompanhamentos, contrato assinado na criação.
 * Qualquer dentista da clínica vê; só o responsável (quem criou) edita, conclui e reabre.
 */
@Injectable()
export class ProceduresService {
  private readonly logger = new Logger(ProceduresService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly procedures: ProceduresRepository,
    private readonly patients: PatientsRepository,
    private readonly contractTemplates: ContractTemplatesRepository,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListProceduresQueryDto): Promise<ProcedureListResponseDto> {
    const { companyId, userId } = RequestContextStore.require();
    const qb = this.dataSource
      .createQueryBuilder(Procedure, 'pr')
      .innerJoin(Patient, 'p', 'p.id = pr.patient_id AND p.company_id = pr.company_id')
      .where('pr.company_id = :companyId', { companyId });
    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      qb.andWhere(new Brackets((w) => w.where('pr.title LIKE :like', { like }).orWhere('p.name LIKE :like', { like })));
    }
    if (query.status) qb.andWhere('pr.status = :status', { status: query.status });
    if (query.patientId) qb.andWhere('pr.patient_id = :patientId', { patientId: query.patientId });
    if (query.mine === 'true') qb.andWhere('pr.dentist_id = :userId', { userId });

    // Em andamento primeiro; depois os mais recentes (como o front). O MySQL ordena ENUM pela posição na definição
    // ('in_progress', 'completed'), então ASC já põe "em andamento" antes.
    const [rows, total] = await qb
      .orderBy('pr.status', 'ASC')
      .addOrderBy('pr.created_at', 'DESC')
      .addOrderBy('pr.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return { data: await this.summaries(rows), meta: PageMetaDto.of(query, total) };
  }

  async get(id: string): Promise<ProcedureDetailDto> {
    const procedure = await this.procedures.findById(id);
    if (!procedure) throw procedureNotFound();
    const [summary] = await this.summaries([procedure]);
    return {
      ...summary,
      description: procedure.description,
      contract: { signedAt: procedure.contractSignedAt.toISOString(), templateName: procedure.contractTemplateName },
      acceptsReports: procedure.status === ProcedureStatus.InProgress,
      updatedAt: procedure.updatedAt.toISOString(),
    };
  }

  /**
   * R14 e R8: paciente da clínica; dentista, clínica, data e registro da assinatura vêm do servidor. O nome do PDF é
   * o do contrato padrão do próprio dentista naquele momento (nunca do formulário).
   */
  async create(dto: CreateProcedureDto, ip: string | null): Promise<ProcedureDetailDto> {
    const { userId } = RequestContextStore.require();
    if (!(await this.patients.exists({ id: dto.patientId }))) throw procedurePatientNotFound();
    const template = await this.contractTemplates.findOne({ dentistId: userId });
    const procedure = await this.procedures.save(
      this.procedures.create({
        patientId: dto.patientId,
        dentistId: userId,
        title: dto.title,
        description: dto.description ?? null,
        status: ProcedureStatus.InProgress,
        completedAt: null,
        contractSignedAt: new Date(),
        contractTemplateName: template?.fileName ?? null,
      }),
    );
    await this.audit.record({ action: 'procedure.create', entityType: 'procedure', entityId: procedure.id, ip });
    this.logger.log(`Procedimento criado: ${procedure.id}`);
    return this.get(procedure.id);
  }

  async update(id: string, dto: UpdateProcedureDto, ip: string | null): Promise<ProcedureDetailDto> {
    const procedure = await this.findManageable(id);
    const patch: Partial<Pick<Procedure, 'title' | 'description'>> = {};
    if (dto.title !== undefined && dto.title !== procedure.title) patch.title = dto.title;
    if (dto.description !== undefined && (dto.description ?? null) !== procedure.description) patch.description = dto.description ?? null;
    if (Object.keys(patch).length > 0) {
      await this.procedures.updateById(id, patch);
      await this.audit.record({ action: 'procedure.update', entityType: 'procedure', entityId: id, ip });
    }
    return this.get(id);
  }

  /** Concluir encerra para novos relatórios (R17); reabrir volta a aceitá-los. Repetir o status atual não muda nada. */
  async setStatus(id: string, status: ProcedureStatus, ip: string | null): Promise<ProcedureDetailDto> {
    const procedure = await this.findManageable(id);
    if (procedure.status !== status) {
      await this.procedures.updateById(id, {
        status,
        completedAt: status === ProcedureStatus.Completed ? new Date() : null,
      });
      await this.audit.record({
        action: status === ProcedureStatus.Completed ? 'procedure.complete' : 'procedure.reopen',
        entityType: 'procedure',
        entityId: id,
        ip,
      });
    }
    return this.get(id);
  }

  /** De outra clínica: 404. Da clínica, mas de outro dentista: 403 (R16; o dentista já pode vê-lo, R15). */
  private async findManageable(id: string): Promise<Procedure> {
    const { userId } = RequestContextStore.require();
    const procedure = await this.procedures.findById(id);
    if (!procedure) throw procedureNotFound();
    if (procedure.dentistId !== userId) throw notResponsible();
    return procedure;
  }

  private async summaries(rows: Procedure[]): Promise<ProcedureSummaryDto[]> {
    if (rows.length === 0) return [];
    const { userId, companyId } = RequestContextStore.require();
    const patientIds = [...new Set(rows.map((r) => r.patientId))];
    const dentistIds = [...new Set(rows.map((r) => r.dentistId))];
    const [patients, dentists, counts] = await Promise.all([
      this.patients.find({ where: { id: In(patientIds) }, select: { id: true, name: true, companyId: true } }),
      this.dataSource.getRepository(User).find({ where: { id: In(dentistIds) }, select: { id: true, name: true } }),
      this.dataSource
        .createQueryBuilder(Report, 'r')
        .select('r.procedure_id', 'procedureId')
        .addSelect('COUNT(*)', 'total')
        .where('r.company_id = :companyId AND r.procedure_id IN (:...ids)', { companyId, ids: rows.map((r) => r.id) })
        .groupBy('r.procedure_id')
        .getRawMany<{ procedureId: string; total: string }>(),
    ]);
    const patientName = new Map(patients.map((p) => [p.id, p.name]));
    const dentistName = new Map(dentists.map((d) => [d.id, d.name]));
    const reportCount = new Map(counts.map((c) => [c.procedureId, Number(c.total)]));
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      patient: { id: r.patientId, name: patientName.get(r.patientId) ?? '' },
      dentist: { id: r.dentistId, name: dentistName.get(r.dentistId) ?? '' },
      isResponsible: r.dentistId === userId,
      reportCount: reportCount.get(r.id) ?? 0,
      createdAt: r.createdAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    }));
  }
}
