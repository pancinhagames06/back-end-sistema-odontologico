import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AccountService } from './account.service';
import { ChangeEmailDto, EmailResponseDto, PersonalDataResponseDto, UpdatePersonalDataDto } from './dto/account.dto';

// Confirmação por senha: mesmo limite do login (evita adivinhar a senha por aqui).
const passwordThrottle = {
  limit: () => Number(process.env.LOGIN_THROTTLE_LIMIT ?? 5),
  ttl: () => Number(process.env.LOGIN_THROTTLE_TTL_MS ?? 60_000),
};

@ApiTags('Minha conta')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('personal-data')
  @Roles(UserRole.Client)
  @ApiOperation({ summary: 'Meus dados pessoais (paciente)' })
  @ApiOkResponse({ type: PersonalDataResponseDto })
  @ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só o cliente.' })
  getPersonalData(): Promise<PersonalDataResponseDto> {
    return this.account.getPersonalData();
  }

  @Patch('personal-data')
  @Roles(UserRole.Client)
  @ApiOperation({
    summary: 'Alterar meus dados pessoais (paciente)',
    description:
      'Só o próprio paciente altera os dados pessoais (D19): nome, telefone e nascimento. O CPF é fixo; o e-mail muda ' +
      'por PATCH /me/email. Vale para a conta e para os cadastros de todas as clínicas que o atendem.',
  })
  @ApiOkResponse({ type: PersonalDataResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR (cpf ou email enviados: "Campo não permitido.").' })
  updatePersonalData(@Body() dto: UpdatePersonalDataDto, @Req() req: Request): Promise<PersonalDataResponseDto> {
    return this.account.updatePersonalData(dto, req.ip ?? null);
  }

  @Patch('email')
  @Throttle({ default: passwordThrottle })
  @ApiOperation({
    summary: 'Trocar meu e-mail de acesso',
    description: 'Qualquer perfil. Exige a senha atual. Para o paciente, o e-mail dos cadastros nas clínicas acompanha.',
  })
  @ApiOkResponse({ type: EmailResponseDto })
  @ApiBadRequestResponse({ description: 'INVALID_PASSWORD ou VALIDATION_ERROR' })
  @ApiConflictResponse({ description: 'USER_EMAIL_TAKEN' })
  changeEmail(@Body() dto: ChangeEmailDto, @Req() req: Request): Promise<EmailResponseDto> {
    return this.account.changeEmail(dto, req.ip ?? null);
  }
}
