import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsEmail,
  IsNotEmpty,
  IsNotEmptyObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { normalizeCnpj } from '../../../common/validators/cnpj';
import { IsCnpj } from '../../../common/validators/is-cnpj.decorator';
import { IsStrongPassword } from '../../../common/validators/password';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const digitsOnlyOrNull = ({ value }: { value: unknown }) => {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'string') return value;
  const digits = value.replace(/\D/g, '');
  return digits === '' ? null : digits;
};

export class CompanyDataDto {
  @ApiProperty({ example: 'Clínica Sorriso Central Ltda.', maxLength: 150, description: 'Razão social' })
  @Transform(trim)
  @IsString({ message: 'Informe a razão social.' })
  @IsNotEmpty({ message: 'Informe a razão social.' })
  @MaxLength(150, { message: 'A razão social deve ter no máximo 150 caracteres.' })
  legalName: string;

  @ApiProperty({ example: 'Clínica Sorriso Central', maxLength: 120, description: 'Nome fantasia (exibido no sistema)' })
  @Transform(trim)
  @IsString({ message: 'Informe o nome fantasia.' })
  @IsNotEmpty({ message: 'Informe o nome fantasia.' })
  @MaxLength(120, { message: 'O nome fantasia deve ter no máximo 120 caracteres.' })
  tradeName: string;

  @ApiProperty({
    example: '12.ABC.345/01DE-35',
    description: 'CNPJ numérico ou alfanumérico, com ou sem máscara. É salvo sem máscara e em maiúsculas.',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? normalizeCnpj(value) : value))
  @IsString({ message: 'Informe o CNPJ.' })
  @IsNotEmpty({ message: 'Informe o CNPJ.' })
  @IsCnpj()
  cnpj: string;

  @ApiProperty({ example: 'contato@sorrisocentral.com.br', description: 'E-mail de contato da clínica' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido para a clínica.' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres.' })
  email: string;

  @ApiPropertyOptional({ example: '(11) 3333-4444', description: 'Telefone com DDD (10 ou 11 dígitos)', nullable: true })
  @Transform(digitsOnlyOrNull)
  @IsOptional()
  @IsString({ message: 'Telefone inválido.' })
  @Matches(/^\d{10,11}$/, { message: 'Informe o telefone com DDD (10 ou 11 dígitos).' })
  phone?: string | null;
}

export class FirstAdminDto {
  @ApiProperty({ example: 'Camila Souza', maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Informe o nome do administrador.' })
  @IsNotEmpty({ message: 'Informe o nome do administrador.' })
  @MaxLength(120, { message: 'O nome deve ter no máximo 120 caracteres.' })
  name: string;

  @ApiProperty({ example: 'camila@sorrisocentral.com.br', description: 'E-mail de login (único no sistema)' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres.' })
  email: string;

  @ApiProperty({ example: 'senhaForte123', minLength: 8, description: 'Mínimo de 8 caracteres, com letras e números' })
  @IsStrongPassword()
  password: string;
}

/** Cadastro de uma nova clínica junto com o seu primeiro administrador. */
export class CreateCompanyDto {
  @ApiProperty({ type: CompanyDataDto })
  @IsDefined({ message: 'Informe os dados da clínica.' })
  @IsNotEmptyObject({}, { message: 'Informe os dados da clínica.' })
  @ValidateNested()
  @Type(() => CompanyDataDto)
  company: CompanyDataDto;

  @ApiProperty({ type: FirstAdminDto })
  @IsDefined({ message: 'Informe os dados do administrador.' })
  @IsNotEmptyObject({}, { message: 'Informe os dados do administrador.' })
  @ValidateNested()
  @Type(() => FirstAdminDto)
  admin: FirstAdminDto;
}
