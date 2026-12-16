import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { AppConfig } from '../../config/configuration';
import { CurrentContext } from '../../common/decorators/current-context.decorator';
import { Public } from '../../common/decorators/public.decorator';
import type { RequestContext } from '../../common/tenancy/request-context';
import { refreshMissing } from './auth.errors';
import { AuthService, type AuthResult } from './auth.service';
import { AuthUserDto, LoginResponseDto, MessageResponseDto } from './dto/auth-response.dto';
import { ForgotPasswordDto, LoginDto, ResetPasswordDto } from './dto/login.dto';
import { PasswordResetService } from './password-reset.service';
import { clearRefreshCookie, readRefreshCookie, REFRESH_COOKIE, setRefreshCookie } from './refresh-cookie';
import type { ClientInfo } from './sessions.service';

// Lidos a cada requisição (validados na inicialização por validateEnv).
const loginThrottle = {
  limit: () => Number(process.env.LOGIN_THROTTLE_LIMIT ?? 5),
  ttl: () => Number(process.env.LOGIN_THROTTLE_TTL_MS ?? 60_000),
};
// Renovação é automática (várias abas, várias vezes por hora): limite mais folgado.
const refreshThrottle = { limit: () => loginThrottle.limit() * 6, ttl: loginThrottle.ttl };

const clientOf = (req: Request): ClientInfo => ({ ip: req.ip ?? null, userAgent: req.get('user-agent') ?? null });

@ApiTags('Autenticação')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  private get cookieSecure(): boolean {
    return this.config.get('session', { infer: true }).cookieSecure;
  }

  private respond(res: Response, result: AuthResult): LoginResponseDto {
    setRefreshCookie(res, result.refresh.refreshToken, result.refresh.refreshExpiresAt, this.cookieSecure);
    res.setHeader('Cache-Control', 'no-store');
    return result.body;
  }

  @Post('login')
  @Public()
  @Throttle({ default: loginThrottle })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Entrar',
    description:
      'Rota pública. Devolve o access token (15 min) no corpo e o refresh token no cookie httpOnly ' +
      `"${REFRESH_COOKIE}" (o JavaScript da página não tem acesso a ele).`,
  })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'INVALID_CREDENTIALS (e-mail inexistente ou senha errada: mesma resposta).' })
  @ApiForbiddenResponse({ description: 'ACCOUNT_INACTIVE ou ACCESS_UNAVAILABLE (só depois de a senha conferir).' })
  @ApiTooManyRequestsResponse({ description: 'TOO_MANY_REQUESTS: limite de tentativas por IP.' })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.respond(res, await this.auth.login(dto, clientOf(req)));
  }

  @Post('refresh')
  @Public()
  @Throttle({ default: refreshThrottle })
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth() // esquema "cookie" (odonto_refresh), registrado em app.setup.ts
  @ApiOperation({
    summary: 'Renovar a sessão',
    description:
      'Usa o cookie de refresh, devolve um access token novo e troca o cookie (rotação). Reutilizar um refresh ' +
      'token já trocado encerra a sessão. Em 401 REFRESH_INVALID logo após outra aba renovar, tente uma vez de novo.',
  })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'REFRESH_MISSING, REFRESH_INVALID ou REFRESH_EXPIRED (o cookie é apagado).' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = readRefreshCookie(req);
    if (token === undefined) throw refreshMissing();
    try {
      return this.respond(res, await this.auth.refresh(token, clientOf(req)));
    } catch (error) {
      clearRefreshCookie(res, this.cookieSecure);
      throw error;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth() // esquema "cookie" (odonto_refresh), registrado em app.setup.ts
  @ApiOperation({
    summary: 'Sair',
    description: 'Encerra a sessão do cookie (o access token dela deixa de valer na hora) e apaga o cookie.',
  })
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readRefreshCookie(req), req.ip ?? null);
    clearRefreshCookie(res, this.cookieSecure);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sair de todos os aparelhos', description: 'Encerra todas as sessões do usuário.' })
  @ApiNoContentResponse()
  async logoutAll(@CurrentContext() context: RequestContext, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logoutAll(context, req.ip ?? null);
    clearRefreshCookie(res, this.cookieSecure);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Usuário autenticado', description: 'Qualquer perfil. Dados conferidos no banco a cada chamada.' })
  @ApiOkResponse({ type: AuthUserDto })
  @ApiUnauthorizedResponse({ description: 'TOKEN_MISSING, TOKEN_INVALID, TOKEN_EXPIRED ou SESSION_INVALID.' })
  me(@CurrentContext() context: RequestContext): Promise<AuthUserDto> {
    return this.auth.describe(context);
  }

  @Post('forgot-password')
  @Public()
  @Throttle({ default: loginThrottle })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Esqueci minha senha',
    description:
      'Rota pública. Se o e-mail for de uma conta ativa, envia um link de redefinição (válido por ' +
      'PASSWORD_RESET_TTL_MINUTES, uso único). A resposta é sempre a mesma e sai antes do envio, para não revelar ' +
      'quais e-mails existem.',
  })
  @ApiAcceptedResponse({ type: MessageResponseDto })
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request): MessageResponseDto {
    this.passwordReset.requestInBackground(dto.email, req.ip ?? null);
    return { message: 'Se o e-mail estiver cadastrado, você receberá as instruções para redefinir a senha.' };
  }

  @Post('reset-password')
  @Public()
  @Throttle({ default: loginThrottle })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Redefinir a senha',
    description: 'Rota pública. Usa o token do link enviado por e-mail. Encerra todas as sessões da conta.',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiBadRequestResponse({ description: 'RESET_TOKEN_INVALID ou VALIDATION_ERROR (senha fora da política).' })
  async resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request): Promise<MessageResponseDto> {
    await this.passwordReset.reset(dto.token, dto.password, req.ip ?? null);
    return { message: 'Senha redefinida. Entre com a nova senha.' };
  }
}
