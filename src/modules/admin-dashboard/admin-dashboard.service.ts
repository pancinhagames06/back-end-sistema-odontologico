import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RequestContextStore } from '../../common/tenancy/request-context';
import { formatCnpj } from '../../common/validators/cnpj';
import { Company } from '../companies/entities/company.entity';
import type { AdminDashboardDto } from './admin-dashboard.dto';

type Row = Record<string, string | number | null>;
const n = (value: string | number | null | undefined) => Number(value ?? 0);

/**
 * Painel do administrador: contagens da clínica do contexto. Toda consulta filtra pelo company_id do contexto
 * (nunca vem do cliente). Só agregados, nunca conteúdo clínico (R13).
 */
@Injectable()
export class AdminDashboardService {
  constructor(private readonly dataSource: DataSource) {}

  async get(): Promise<AdminDashboardDto> {
    const companyId = RequestContextStore.requireCompanyId();
    const q = (sql: string) => this.dataSource.query<Row[]>(sql, [companyId]).then((rows) => rows[0] ?? {});
    const since = new Date(Date.now() - 30 * 86_400_000);

    const [company, staff, clients, patients, procedures, reports] = await Promise.all([
      this.dataSource.getRepository(Company).findOneByOrFail({ id: companyId }),
      // admin/dentista/recepcionista: vínculo com a clínica
      q(`SELECT
           SUM(u.role = 'admin' AND u.status = 'active') AS admins_active,
           SUM(u.role = 'admin' AND u.status = 'inactive') AS admins_inactive,
           SUM(u.role = 'dentist' AND u.status = 'active') AS dentists_active,
           SUM(u.role = 'dentist' AND u.status = 'inactive') AS dentists_inactive,
           SUM(u.role = 'receptionist' AND u.status = 'active') AS receptionists_active,
           SUM(u.role = 'receptionist' AND u.status = 'inactive') AS receptionists_inactive
         FROM users u JOIN user_companies uc ON uc.user_id = u.id
         WHERE uc.company_id = ?`),
      // cliente: cadastro de paciente na clínica (conta compartilhada conta uma vez)
      q(`SELECT
           SUM(u.status = 'active') AS active,
           SUM(u.status = 'inactive') AS inactive
         FROM users u
         WHERE u.id IN (SELECT pa.user_id FROM patient_accounts pa WHERE pa.company_id = ?)`),
      q(`SELECT
           COUNT(*) AS total,
           SUM(EXISTS (SELECT 1 FROM patient_accounts pa WHERE pa.patient_id = p.id AND pa.company_id = p.company_id)) AS with_access,
           SUM(NOT EXISTS (SELECT 1 FROM anamneses a WHERE a.patient_id = p.id AND a.company_id = p.company_id)) AS without_anamnesis
         FROM patients p WHERE p.company_id = ?`),
      q(`SELECT
           SUM(status = 'in_progress') AS in_progress,
           SUM(status = 'completed') AS completed
         FROM procedures WHERE company_id = ?`),
      this.dataSource
        .query<Row[]>(
          `SELECT COUNT(*) AS total, SUM(shared_with_patient = 1) AS shared, SUM(created_at >= ?) AS last30
           FROM reports WHERE company_id = ?`,
          [since, companyId],
        )
        .then((rows) => rows[0] ?? {}),
    ]);

    const accounts = {
      admins: { active: n(staff.admins_active), inactive: n(staff.admins_inactive) },
      dentists: { active: n(staff.dentists_active), inactive: n(staff.dentists_inactive) },
      receptionists: { active: n(staff.receptionists_active), inactive: n(staff.receptionists_inactive) },
      clients: { active: n(clients.active), inactive: n(clients.inactive) },
    };
    return {
      clinic: { id: company.id, tradeName: company.tradeName, cnpjFormatted: formatCnpj(company.cnpj) },
      accounts: {
        ...accounts,
        active: accounts.admins.active + accounts.dentists.active + accounts.receptionists.active + accounts.clients.active,
      },
      patients: {
        total: n(patients.total),
        withAccess: n(patients.with_access),
        withoutAccess: n(patients.total) - n(patients.with_access),
        withoutAnamnesis: n(patients.without_anamnesis),
      },
      procedures: { inProgress: n(procedures.in_progress), completed: n(procedures.completed) },
      reports: { total: n(reports.total), shared: n(reports.shared), last30Days: n(reports.last30) },
    };
  }
}
