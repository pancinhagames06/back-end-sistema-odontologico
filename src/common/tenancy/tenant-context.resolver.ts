import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppException } from '../filters/app.exception';
import { CompanyStatus } from '../../modules/companies/entities/company.entity';
import { User, UserRole, UserStatus } from '../../modules/users/entities/user.entity';
import type { RequestContext } from './request-context';

export const sessionInvalid = () =>
  new AppException(HttpStatus.UNAUTHORIZED, 'SESSION_INVALID', 'Sua sessão não é mais válida. Entre novamente.');

/**
 * Monta o contexto da requisição a partir do id do usuário autenticado, sempre consultando o banco:
 * - usuário precisa existir e estar ativo;
 * - admin/dentista: a clínica vem do vínculo user_companies (e a clínica precisa estar ativa). Se o token
 *   indicar uma clínica (claim "cid"), o vínculo com ELA é conferido; nunca se aceita clínica sem vínculo;
 * - cliente: sem clínica; o escopo são os cadastros de paciente ligados à conta (patient_accounts).
 * Qualquer falha -> 401 genérico (não revela o motivo).
 */
@Injectable()
export class TenantContextResolver {
  constructor(private readonly dataSource: DataSource) {}

  async resolve(userId: string, requestedCompanyId?: string | null): Promise<RequestContext> {
    const user = await this.dataSource.getRepository(User).findOne({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });
    if (!user || user.status !== UserStatus.Active) throw sessionInvalid();

    if (user.role === UserRole.Client) {
      const rows: Array<{ patient_id: string }> = await this.dataSource.query(
        `SELECT pa.patient_id
           FROM patient_accounts pa
           JOIN companies c ON c.id = pa.company_id AND c.status = ?
          WHERE pa.user_id = ?
          ORDER BY pa.patient_id`,
        [CompanyStatus.Active, user.id],
      );
      return { userId: user.id, role: user.role, companyId: null, patientIds: rows.map((r) => r.patient_id) };
    }

    const memberships: Array<{ company_id: string }> = await this.dataSource.query(
      `SELECT uc.company_id
         FROM user_companies uc
         JOIN companies c ON c.id = uc.company_id AND c.status = ?
        WHERE uc.user_id = ?
        ORDER BY uc.created_at, uc.company_id`,
      [CompanyStatus.Active, user.id],
    );
    const companyIds = memberships.map((m) => m.company_id);

    let companyId: string | undefined;
    if (requestedCompanyId) {
      companyId = companyIds.includes(requestedCompanyId) ? requestedCompanyId : undefined;
    } else if (companyIds.length === 1) {
      companyId = companyIds[0];
    }
    if (!companyId) throw sessionInvalid();

    return { userId: user.id, role: user.role, companyId, patientIds: [] };
  }
}
