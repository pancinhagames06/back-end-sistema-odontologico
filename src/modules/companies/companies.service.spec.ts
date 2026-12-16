import { QueryFailedError } from 'typeorm';
import { AppException } from '../../common/filters/app.exception';
import type { PasswordHasher } from '../../common/security/password-hasher.service';
import { CompaniesRepository } from './companies.repository';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { Company, CompanyStatus } from './entities/company.entity';
import { User, UserRole, UserStatus } from '../users/entities/user.entity';

const dto: CreateCompanyDto = {
  company: { legalName: 'Clínica Teste Ltda.', tradeName: 'Clínica Teste', cnpj: '12ABC34501DE35', email: 'c@t.com' },
  admin: { name: 'Ana', email: 'ana@t.com', password: 'senha1234' },
};

function setup(overrides: Partial<Record<'existsByCnpj' | 'emailInUse', boolean>> = {}) {
  const company = Object.assign(new Company(), {
    id: 'c1', ...dto.company, phone: null, status: CompanyStatus.Active, createdAt: new Date('2026-12-16T12:00:00Z'),
  });
  const admin = Object.assign(new User(), {
    id: 'u1', name: 'Ana', email: 'ana@t.com', role: UserRole.Admin, status: UserStatus.Active, passwordHash: 'HASH',
  });
  const repo = {
    existsByCnpj: jest.fn().mockResolvedValue(overrides.existsByCnpj ?? false),
    emailInUse: jest.fn().mockResolvedValue(overrides.emailInUse ?? false),
    createWithAdmin: jest.fn(async (_c: unknown, _a: unknown, before?: (m: unknown) => Promise<void>) => {
      if (before) await before({});
      return { company, admin };
    }),
  };
  const hasher = { hash: jest.fn().mockResolvedValue('HASH'), verify: jest.fn() };
  const service = new CompaniesService(repo as unknown as CompaniesRepository, hasher as unknown as PasswordHasher);
  return { service, repo, hasher };
}

describe('CompaniesService.signup', () => {
  it('grava o hash (nunca a senha) e devolve dados sem segredos', async () => {
    const { service, repo, hasher } = setup();
    const result = await service.signup(dto);

    expect(hasher.hash).toHaveBeenCalledWith('senha1234');
    const [, adminData] = repo.createWithAdmin.mock.calls[0];
    expect(adminData).toEqual({ name: 'Ana', email: 'ana@t.com', passwordHash: 'HASH' });
    expect(JSON.stringify(result)).not.toContain('HASH');
    expect(JSON.stringify(result)).not.toContain('senha1234');
    expect(result.company.cnpjFormatted).toBe('12.ABC.345/01DE-35');
    expect(result.admin.role).toBe(UserRole.Admin);
  });

  it('recusa CNPJ já cadastrado', async () => {
    const { service } = setup({ existsByCnpj: true });
    await expect(service.signup(dto)).rejects.toMatchObject({ code: 'COMPANY_CNPJ_TAKEN' });
  });

  it('recusa e-mail de administrador em uso', async () => {
    const { service } = setup({ emailInUse: true });
    await expect(service.signup(dto)).rejects.toMatchObject({ code: 'USER_EMAIL_TAKEN' });
  });

  it.each([
    ["Duplicate entry 'X' for key 'companies.uq_companies_cnpj'", 'COMPANY_CNPJ_TAKEN'],
    ["Duplicate entry 'X' for key 'users.uq_users_email'", 'USER_EMAIL_TAKEN'],
  ])('converte violação de índice único em 409 (%s)', async (sqlMessage, code) => {
    const { service, repo } = setup();
    repo.createWithAdmin.mockRejectedValueOnce(
      new QueryFailedError('INSERT', [], Object.assign(new Error(sqlMessage), { code: 'ER_DUP_ENTRY', sqlMessage })),
    );
    const error = await service.signup(dto).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppException);
    expect(error).toMatchObject({ code });
  });

  it('não esconde erros inesperados', async () => {
    const { service, repo } = setup();
    repo.createWithAdmin.mockRejectedValueOnce(new Error('conexão perdida'));
    await expect(service.signup(dto)).rejects.toThrow('conexão perdida');
  });
});
