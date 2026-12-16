import { Injectable, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { PasswordHasher } from '../../common/security/password-hasher.service';
import { adminEmailTaken, companyCnpjTaken } from './companies.errors';
import { CompaniesRepository } from './companies.repository';
import { CreateCompanyDto } from './dto/create-company.dto';
import { CompanyAdminResponseDto, CompanyResponseDto, CompanySignupResponseDto } from './dto/company-response.dto';

@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly companies: CompaniesRepository,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  /**
   * Cadastro de clínica (público): cria a clínica e o seu primeiro administrador.
   * - CNPJ já validado e normalizado no DTO; único no sistema.
   * - E-mail do administrador único no sistema (é o login).
   * - status, cargo e vínculo são definidos aqui, nunca pelo corpo da requisição.
   */
  async signup(dto: CreateCompanyDto): Promise<CompanySignupResponseDto> {
    // Hash fora da transação: é a parte lenta e não depende do banco.
    const passwordHash = await this.passwordHasher.hash(dto.admin.password);

    try {
      const result = await this.companies.createWithAdmin(
        {
          legalName: dto.company.legalName,
          tradeName: dto.company.tradeName,
          cnpj: dto.company.cnpj,
          email: dto.company.email,
          phone: dto.company.phone ?? null,
        },
        { name: dto.admin.name, email: dto.admin.email, passwordHash },
        async (manager) => {
          // Checagem com mensagem amigável. A unicidade real é garantida pelos índices UNIQUE.
          if (await this.companies.existsByCnpj(dto.company.cnpj, manager)) throw companyCnpjTaken();
          if (await this.companies.emailInUse(dto.admin.email, manager)) throw adminEmailTaken();
        },
      );
      this.logger.log(`Clínica criada: ${result.company.id}`);
      return { company: CompanyResponseDto.from(result.company), admin: CompanyAdminResponseDto.from(result.admin) };
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }
}

/** Duas requisições simultâneas podem passar pela checagem: o índice UNIQUE decide e vira 409. */
function mapUniqueViolation(error: unknown): unknown {
  if (error instanceof QueryFailedError) {
    const driverError = error.driverError as { code?: string; sqlMessage?: string } | undefined;
    if (driverError?.code === 'ER_DUP_ENTRY') {
      if (driverError.sqlMessage?.includes('uq_companies_cnpj')) return companyCnpjTaken();
      if (driverError.sqlMessage?.includes('uq_users_email')) return adminEmailTaken();
    }
  }
  return error;
}
