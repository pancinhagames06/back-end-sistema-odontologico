import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { CompaniesService } from './companies.service';
import { CompanySignupResponseDto } from './dto/company-response.dto';
import { CreateCompanyDto } from './dto/create-company.dto';

// Lido a cada requisição (já validado na inicialização por validateEnv).
const signupThrottle = {
  limit: () => Number(process.env.SIGNUP_THROTTLE_LIMIT ?? 5),
  ttl: () => Number(process.env.SIGNUP_THROTTLE_TTL_MS ?? 600_000),
};

@ApiTags('Clínicas')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Post()
  @Public()
  // Rota pública que cria contas: limite baixo por IP (padrão: 5 cadastros a cada 10 minutos).
  @Throttle({ default: { limit: signupThrottle.limit, ttl: signupThrottle.ttl } })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Cadastrar clínica',
    description:
      'Rota pública. Cria a clínica (com CNPJ numérico ou alfanumérico) e o seu primeiro administrador, que depois ' +
      'entra pelo login. Não devolve token nem senha. Campos fora do contrato são recusados.',
  })
  @ApiCreatedResponse({ type: CompanySignupResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR: campos inválidos (ex.: "company.cnpj": "CNPJ inválido…").' })
  @ApiConflictResponse({ description: 'COMPANY_CNPJ_TAKEN ou USER_EMAIL_TAKEN.' })
  @ApiTooManyRequestsResponse({ description: 'TOO_MANY_REQUESTS: limite de cadastros por IP atingido.' })
  signup(@Body() dto: CreateCompanyDto): Promise<CompanySignupResponseDto> {
    return this.companiesService.signup(dto);
  }
}
