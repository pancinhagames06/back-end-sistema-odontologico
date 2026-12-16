import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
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

  @IsString() @IsNotEmpty()
  JWT_EXPIRES_IN = '8h';

  @Transform(toInt) @IsInt() @Min(1000)
  THROTTLE_TTL_MS = 60000;

  @Transform(toInt) @IsInt() @Min(1)
  THROTTLE_LIMIT = 100;

  @IsOptional() @Transform(toInt) @IsInt() @Min(1)
  SIGNUP_THROTTLE_LIMIT?: number;

  @IsOptional() @Transform(toInt) @IsInt() @Min(1000)
  SIGNUP_THROTTLE_TTL_MS?: number;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, { enableImplicitConversion: false });
  const errors = validateSync(validated, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const details = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`).join('\n');
    // Mostra só o nome da variável e a regra, nunca o valor (pode ser um segredo).
    throw new Error(`Configuração de ambiente inválida:\n${details}`);
  }
  return validated;
}
