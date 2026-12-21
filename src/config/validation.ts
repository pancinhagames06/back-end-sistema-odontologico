import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const toInt = ({ value }: { value: unknown }) => (value === undefined || value === '' ? undefined : Number(value));

/** Variáveis de ambiente aceitas. A aplicação não sobe se alguma obrigatória faltar ou for inválida. */
class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Transform(toInt) @IsInt() @Min(1) @Max(65535)
  PORT = 3000;

  @IsOptional() @IsString()
  CORS_ORIGINS?: string;

  @IsString() @IsNotEmpty()
  DB_HOST: string;

  @Transform(toInt) @IsInt() @Min(1) @Max(65535)
  DB_PORT = 3306;

  @IsString() @IsNotEmpty()
  DB_USERNAME: string;

  @IsString()
  DB_PASSWORD: string;

  @IsString() @IsNotEmpty()
  DB_DATABASE: string;

  @IsOptional() @IsIn(['true', 'false'])
  DB_ALLOW_PUBLIC_KEY_RETRIEVAL?: string;

  @IsString() @MinLength(32, { message: 'JWT_SECRET deve ter pelo menos 32 caracteres.' })
  JWT_SECRET: string;

  @IsString()
  @Matches(/^\d+[smhd]$/, { message: 'JWT_EXPIRES_IN deve ser um número com unidade s, m, h ou d (ex.: 8h).' })
  JWT_EXPIRES_IN = '15m';

  @Transform(toInt) @IsInt() @Min(1000)
  THROTTLE_TTL_MS = 60000;

  @Transform(toInt) @IsInt() @Min(1)
  THROTTLE_LIMIT = 100;

  @IsOptional() @Transform(toInt) @IsInt() @Min(1)
  SIGNUP_THROTTLE_LIMIT?: number;

  @IsOptional() @Transform(toInt) @IsInt() @Min(1000)
  SIGNUP_THROTTLE_TTL_MS?: number;

  @IsOptional() @Transform(toInt) @IsInt() @Min(1)
  LOGIN_THROTTLE_LIMIT?: number;

  @IsOptional() @Transform(toInt) @IsInt() @Min(1000)
  LOGIN_THROTTLE_TTL_MS?: number;

  // ---- Sessão (refresh token em cookie httpOnly) ----
  @Transform(toInt) @IsInt() @Min(1) @Max(90)
  REFRESH_TOKEN_TTL_DAYS = 7;

  @Transform(toInt) @IsInt() @Min(1) @Max(365)
  SESSION_MAX_DAYS = 30;

  @Transform(toInt) @IsInt() @Min(0) @Max(60)
  REFRESH_REUSE_GRACE_SECONDS = 10;

  @IsOptional() @IsIn(['true', 'false'])
  COOKIE_SECURE?: string;

  // ---- Arquivos (contrato padrão), ADR-0004 ----
  @IsString() @IsNotEmpty()
  STORAGE_DIR = './storage';

  // ---- Recuperação de senha por e-mail ----
  @IsUrl({ require_tld: false, protocols: ['http', 'https'], require_protocol: true }, { message: 'FRONTEND_URL deve ser uma URL (ex.: http://localhost:5173).' })
  FRONTEND_URL = 'http://localhost:5173';

  @Transform(toInt) @IsInt() @Min(5) @Max(1440)
  PASSWORD_RESET_TTL_MINUTES = 30;

  @IsString() @IsNotEmpty()
  MAIL_HOST = 'localhost';

  @Transform(toInt) @IsInt() @Min(1) @Max(65535)
  MAIL_PORT = 1025;

  @IsOptional() @IsIn(['true', 'false'])
  MAIL_SECURE?: string;

  @IsOptional() @IsString()
  MAIL_USER?: string;

  @IsOptional() @IsString()
  MAIL_PASSWORD?: string;

  @IsString() @IsNotEmpty()
  MAIL_FROM = 'Sistema Odontológico <nao-responda@odonto.local>';
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: false });
  const errors = validateSync(validated, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const details = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`).join('\n');
    // Mostra só o nome da variável e a regra, nunca o valor (pode ser um segredo).
    throw new Error(`Configuração de ambiente inválida:\n${details}`);
  }
  // Em produção o cookie de sessão precisa ser Secure (só HTTPS).
  if (validated.NODE_ENV === NodeEnv.Production && validated.COOKIE_SECURE === 'false') {
    throw new Error('Configuração de ambiente inválida:\nCOOKIE_SECURE não pode ser false em produção.');
  }
  if (validated.SESSION_MAX_DAYS < validated.REFRESH_TOKEN_TTL_DAYS) {
    throw new Error('Configuração de ambiente inválida:\nSESSION_MAX_DAYS deve ser maior ou igual a REFRESH_TOKEN_TTL_DAYS.');
  }
  return validated;
}
