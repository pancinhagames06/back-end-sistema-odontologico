import { Injectable, Logger } from '@nestjs/common';
import { DataSource, In, Like, QueryFailedError, type EntityManager, type FindOptionsWhere } from 'typeorm';
import { escapeLike } from '../../common/dto/transforms';
import { PageMetaDto } from '../../common/dto/pagination.dto';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { AuditService } from '../audit/audit.service';
import { User } from '../users/entities/user.entity';
import type { AnamnesisInputDto, AnamnesisResponseDto } from './dto/anamnesis.dto';
import type { ListPatientsQueryDto, PatientListResponseDto, PatientResponseDto } from './dto/patient.dto';
import { Anamnesis } from './entities/anamnesis.entity';
import type { Patient } from './entities/patient.entity';
import { anamnesisNotFound, patientNotFound } from './patients.errors';
import { AnamnesesRepository, PatientsRepository } from './patients.repository';

/** A busca só vira busca por CPF quando tem apenas dígitos e pontuação (igual ao front). */
const CPF_LIKE = /^[\d.\-\s]+$/;

/**
 * Pacientes e anamnese do dentista (R1–R5). Tudo passa pelos repositórios com escopo de clínica:
 * paciente de outra clínica simplesmente não existe (404).
 */
@Injectable()
export class PatientsService {
  private readonly logger = new Logger(PatientsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly patients: PatientsRepository,
    private readonly anamneses: AnamnesesRepository,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListPatientsQueryDto): Promise<PatientListResponseDto> {
    let where: FindOptionsWhere<Patient>[] | undefined;
    if (query.q) {
      const like = Like(`%${escapeLike(query.q)}%`);
      where = [{ name: like }, { email: like }];
      const digits = query.q.replace(/\D/g, '');
      if (CPF_LIKE.test(query.q) && digits) where.push({ cpf: Like(`%${digits}%`) });
    }
    const [patients, total] = await this.patients.findAndCount({
      where,
      order: { name: 'ASC', id: 'ASC' },
      skip: query.skip,
      take: query.pageSize,
    });
    const withAnamnesis = await this.patientsWithAnamnesis(patients.map((p) => p.id));
    return { data: patients.map((p) => toPatient(p, withAnamnesis.has(p.id))), meta: PageMetaDto.of(query, total) };
  }

  async get(id: string): Promise<PatientResponseDto> {
    const patient = await this.findPatient(id);
    return toPatient(patient, await this.anamneses.exists({ patientId: id }));
  }

  /** Leitura da anamnese: dado de saúde, auditada (D10). */
  async getAnamnesis(patientId: string, ip: string | null): Promise<AnamnesisResponseDto> {
    await this.findPatient(patientId);
    const anamnesis = await this.anamneses.findByPatient(patientId);
    if (!anamnesis) throw anamnesisNotFound();
    await this.audit.record({ action: 'anamnesis.read', entityType: 'patient', entityId: patientId, ip });
    return this.toAnamnesis(anamnesis);
  }

  /**
   * Registra ou atualiza a anamnese da clínica (R4). Quem registrou primeiro continua como autor (filledBy),
   * como no front; quem alterou fica na auditoria.
   */
  async saveAnamnesis(patientId: string, dto: AnamnesisInputDto, ip: string | null): Promise<AnamnesisResponseDto> {
    await this.findPatient(patientId);
    const run = () => this.dataSource.transaction((manager) => this.upsertAnamnesis(manager, patientId, dto));
    let created: boolean;
    try {
      created = await run();
    } catch (error) {
      // Dois dentistas registrando ao mesmo tempo: o segundo vira atualização.
      if (!isDuplicate(error, 'uq_anamneses_patient')) throw error;
      created = await run();
    }
    await this.audit.record({ action: created ? 'anamnesis.create' : 'anamnesis.update', entityType: 'patient', entityId: patientId, ip });
    const saved = await this.anamneses.findByPatient(patientId);
    return this.toAnamnesis(saved!);
  }

  private async upsertAnamnesis(manager: EntityManager, patientId: string, dto: AnamnesisInputDto): Promise<boolean> {
    const ctx = RequestContextStore.require();
    // Trava a linha do paciente (que sempre existe): dois registros ao mesmo tempo ficam em fila. Travar a anamnese
    // que ainda não existe usaria "gap lock" e causaria deadlock no MySQL.
    await this.patients.withManager(manager).findOne({ id: patientId }, { lock: { mode: 'pessimistic_write' } });
    const anamneses = this.anamneses.withManager(manager);
    const current = await anamneses.findOne({ patientId });
    if (current) {
      await anamneses.update({ id: current.id }, anamnesisFields(dto));
      return false;
    }
    await anamneses.save(anamneses.create({ patientId, filledBy: ctx.userId, ...anamnesisFields(dto) }));
    return true;
  }

  private async findPatient(id: string): Promise<Patient> {
    const patient = await this.patients.findById(id);
    if (!patient) throw patientNotFound();
    return patient;
  }

  private async patientsWithAnamnesis(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.anamneses.find({ where: { patientId: In(ids) }, select: { patientId: true, companyId: true } });
    return new Set(rows.map((r) => r.patientId));
  }

  private async toAnamnesis(a: Anamnesis): Promise<AnamnesisResponseDto> {
    const author = a.filledBy
      ? await this.dataSource.getRepository(User).findOne({ where: { id: a.filledBy }, select: { id: true, name: true } })
      : null;
    return {
      id: a.id,
      patientId: a.patientId,
      chiefComplaint: a.chiefComplaint,
      medicalTreatment: { active: a.medicalTreatment, details: a.medicalTreatmentDetails },
      conditions: a.conditions,
      otherConditions: a.otherConditions,
      medications: { uses: a.usesMedications, details: a.medicationsDetails },
      allergies: { has: a.hasAllergies, details: a.allergiesDetails },
      pregnancy: a.pregnancy,
      smoking: a.smoking,
      surgeries: a.surgeries,
      lastDentalVisit: a.lastDentalVisit,
      brushing: a.brushing,
      flossing: a.flossing,
      symptoms: a.symptoms,
      notes: a.notes,
      filledBy: author ? { id: author.id, name: author.name } : null,
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    };
  }
}

/** DTO → colunas. Detalhes só são guardados quando a resposta é "Sim" (como no front). */
function anamnesisFields(dto: AnamnesisInputDto) {
  return {
    chiefComplaint: dto.chiefComplaint,
    medicalTreatment: dto.medicalTreatment.active,
    medicalTreatmentDetails: dto.medicalTreatment.active ? (dto.medicalTreatment.details ?? null) : null,
    conditions: [...dto.conditions],
    otherConditions: dto.otherConditions ?? null,
    usesMedications: dto.medications.uses,
    medicationsDetails: dto.medications.uses ? (dto.medications.details ?? null) : null,
    hasAllergies: dto.allergies.has,
    allergiesDetails: dto.allergies.has ? (dto.allergies.details ?? null) : null,
    pregnancy: dto.pregnancy,
    smoking: dto.smoking,
    surgeries: dto.surgeries ?? null,
    lastDentalVisit: dto.lastDentalVisit ?? null,
    brushing: dto.brushing ?? null,
    flossing: dto.flossing ?? null,
    symptoms: [...dto.symptoms],
    notes: dto.notes ?? null,
  };
}

function toPatient(p: Patient, hasAnamnesis: boolean): PatientResponseDto {
  return {
    id: p.id,
    name: p.name,
    email: p.email,
    cpf: p.cpf,
    phone: p.phone,
    birthDate: p.birthDate,
    hasAnamnesis,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function isDuplicate(error: unknown, constraint: string): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as { code?: string; sqlMessage?: string } | undefined;
  return driverError?.code === 'ER_DUP_ENTRY' && Boolean(driverError.sqlMessage?.includes(constraint));
}
