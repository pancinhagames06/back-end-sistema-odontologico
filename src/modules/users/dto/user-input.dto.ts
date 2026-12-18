import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { digitsOnly, digitsOnlyOrNull, searchText, trim, trimLower } from '../../../common/dto/transforms';
import { IsStrongPassword } from '../../../common/validators/password';
import { UserRole, UserStatus } from '../entities/user.entity';

const ROLE_MESSAGE = 'Escolha o cargo.';
const isRole = (role: UserRole) => (o: { role?: unknown }) => o.role === role;

/**
 * Campos comuns. Regras iguais às do formulário do front (UserFormModal / validateUserForm).
 * CPF: só a forma (11 dígitos), como no front, que usa dados fictícios (ver D17 em docs/scope.md).
 */
class UserFieldsDto {
  @ApiProperty({ example: 'Dra. Marina Costa', maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Informe o nome completo.' })
  @IsNotEmpty({ message: 'Informe o nome completo.' })
  @MaxLength(120, { message: 'O nome deve ter no máximo 120 caracteres.' })
  name: string;

  @ApiProperty({ example: 'marina@clinica.test' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres.' })
  email: string;
}

export class CreateUserDto extends UserFieldsDto {
  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole, { message: ROLE_MESSAGE })
  role: UserRole;

  @ApiProperty({
    example: 'senhaForte123',
    description: 'Senha inicial. Ignorada quando o cliente já tem conta (vínculo com outra clínica).',
  })
  @IsStrongPassword()
  password: string;

  @ApiPropertyOptional({ example: 'CRO-SP 123456', description: 'Obrigatório para dentista.' })
  @ValidateIf(isRole(UserRole.Dentist))
  @Transform(trim)
  @IsString({ message: 'Informe o registro profissional (CRO).' })
  @IsNotEmpty({ message: 'Informe o registro profissional (CRO).' })
  @MaxLength(30, { message: 'O CRO deve ter no máximo 30 caracteres.' })
  cro?: string;

  @ApiPropertyOptional({ example: 'Ortodontia', description: 'Obrigatório para dentista.' })
  @ValidateIf(isRole(UserRole.Dentist))
  @Transform(trim)
  @IsString({ message: 'Informe a especialidade.' })
  @IsNotEmpty({ message: 'Informe a especialidade.' })
  @MaxLength(80, { message: 'A especialidade deve ter no máximo 80 caracteres.' })
  specialty?: string;

  @ApiPropertyOptional({ example: '123.456.789-09', description: 'Obrigatório para cliente. Com ou sem máscara.' })
  @ValidateIf(isRole(UserRole.Client))
  @Transform(digitsOnly)
  @IsString({ message: 'Informe um CPF com 11 dígitos.' })
  @Matches(/^\d{11}$/, { message: 'Informe um CPF com 11 dígitos.' })
  cpf?: string;

  @ApiPropertyOptional({ example: '(11) 98888-7777', nullable: true, description: 'Opcional, só para cliente.' })
  @ValidateIf((o: CreateUserDto) => o.role === UserRole.Client && o.phone !== null && o.phone !== undefined)
  @Transform(digitsOnlyOrNull)
  @IsString({ message: 'Informe um telefone com DDD.' })
  @Matches(/^\d{10,11}$/, { message: 'Informe um telefone com DDD (10 ou 11 dígitos).' })
  phone?: string | null;
}

/** PATCH: só os campos enviados mudam. Campos de outro cargo são recusados no service. */
export class UpdateUserDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Informe o nome completo.' })
  @IsNotEmpty({ message: 'Informe o nome completo.' })
  @MaxLength(120, { message: 'O nome deve ter no máximo 120 caracteres.' })
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres.' })
  email?: string;

  @ApiPropertyOptional({ description: 'Só dentista.' })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Informe o registro profissional (CRO).' })
  @IsNotEmpty({ message: 'Informe o registro profissional (CRO).' })
  @MaxLength(30, { message: 'O CRO deve ter no máximo 30 caracteres.' })
  cro?: string;

  @ApiPropertyOptional({ description: 'Só dentista.' })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Informe a especialidade.' })
  @IsNotEmpty({ message: 'Informe a especialidade.' })
  @MaxLength(80, { message: 'A especialidade deve ter no máximo 80 caracteres.' })
  specialty?: string;

  @ApiPropertyOptional({ description: 'Só cliente.' })
  @IsOptional()
  @Transform(digitsOnly)
  @IsString({ message: 'Informe um CPF com 11 dígitos.' })
  @Matches(/^\d{11}$/, { message: 'Informe um CPF com 11 dígitos.' })
  cpf?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Só cliente. Vazio ou null apaga.' })
  @ValidateIf((o: UpdateUserDto) => o.phone !== null && o.phone !== undefined)
  @Transform(digitsOnlyOrNull)
  @IsString({ message: 'Informe um telefone com DDD.' })
  @Matches(/^\d{10,11}$/, { message: 'Informe um telefone com DDD (10 ou 11 dígitos).' })
  phone?: string | null;
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: UserStatus })
  @IsEnum(UserStatus, { message: 'Status inválido.' })
  status: UserStatus;
}

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Busca no nome ou e-mail (sem diferenciar maiúsculas e acentos).' })
  @IsOptional()
  @Transform(searchText)
  @IsString()
  @MaxLength(100, { message: 'A busca deve ter no máximo 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsIn(Object.values(UserRole), { message: 'Cargo inválido.' })
  role?: UserRole;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsIn(Object.values(UserStatus), { message: 'Status inválido.' })
  status?: UserStatus;
}
