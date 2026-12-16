import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { AuditLog } from './entities/audit-log.entity';

export interface AuditEntry {
  action: string; // ex.: 'report.read', 'patient.create'
  entityType: string; // ex.: 'report'
  entityId?: string | null;
  ip?: string | null;
  /** Clínica do registro. Padrão: clínica do contexto (para o cliente, informe a clínica do registro lido). */
  companyId?: string | null;
  /** Usuário da ação. Padrão: usuário do contexto (informe em rotas públicas, como o login). */
  userId?: string | null;
}

/** Registro de auditoria (ADR-0006): quem, quando, o quê. Nunca recebe conteúdo clínico. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly dataSource: DataSource) {}

  async record(entry: AuditEntry): Promise<void> {
    const ctx = RequestContextStore.get();
    await this.dataSource.getRepository(AuditLog).insert({
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      ip: entry.ip ?? null,
      userId: entry.userId !== undefined ? entry.userId : (ctx?.userId ?? null),
      companyId: entry.companyId !== undefined ? entry.companyId : (ctx?.companyId ?? null),
    });
    this.logger.debug(`${entry.action} ${entry.entityType}:${entry.entityId ?? '-'}`);
  }
}
