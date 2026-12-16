import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { UserCompany } from '../users/entities/user-company.entity';
import { User, UserRole, UserStatus } from '../users/entities/user.entity';
import { Company, CompanyStatus } from './entities/company.entity';

export interface NewCompanyData {
  legalName: string;
  tradeName: string;
  cnpj: string;
  email: string;
  phone: string | null;
}

export interface NewAdminData {
  name: string;
  email: string;
  passwordHash: string;
}

/** Persistência de clínicas. Operações que mexem em várias tabelas rodam numa única transação. */
@Injectable()
export class CompaniesRepository {
  constructor(private readonly dataSource: DataSource) {}

  existsByCnpj(cnpj: string, manager: EntityManager = this.dataSource.manager): Promise<boolean> {
    return manager.exists(Company, { where: { cnpj } });
  }

  emailInUse(email: string, manager: EntityManager = this.dataSource.manager): Promise<boolean> {
    return manager.exists(User, { where: { email } });
  }

  /** Cria clínica + administrador + vínculo. Se qualquer passo falhar, nada é gravado. */
  createWithAdmin(
    company: NewCompanyData,
    admin: NewAdminData,
    beforeInsert?: (manager: EntityManager) => Promise<void>,
  ): Promise<{ company: Company; admin: User }> {
    return this.dataSource.transaction(async (manager) => {
      if (beforeInsert) await beforeInsert(manager);

      const savedCompany = await manager.save(
        manager.create(Company, { ...company, status: CompanyStatus.Active }),
      );
      const savedAdmin = await manager.save(
        manager.create(User, { ...admin, role: UserRole.Admin, status: UserStatus.Active }),
      );
      await manager.save(manager.create(UserCompany, { userId: savedAdmin.id, companyId: savedCompany.id }));

      return { company: savedCompany, admin: savedAdmin };
    });
  }
}
