import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { digitsOnlyOrNull, trim, trimLower } from '../../../common/dto/transforms';
import { IsBirthDate } from '../../../common/validators/birth-date';
import { IsStrongPassword, PASSWORD_MAX_LENGTH } from '../../../common/validators/password';

const isPresent = (_: object, value: unknown) => value !== null && value !== undefined;

/**
 * Dados pessoais que o próprio paciente altera (D19). CPF fica fixo; e-mail tem rota própria, com senha.
 * Só os campos enviados mudam; telefone e nascimento: "" ou null apagam.
 */
export class UpdatePersonalDataDto {
  @ApiPropertyOptional({ example: 'Marina Oliveira', maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Informe o nome completo.' })
  @IsNotEmpty({ message: 'Informe o nome completo.' })
  @MaxLength(120, { message: 'O nome deve ter no máximo 120 caracteres.' })
  name?: string;

  @ApiPropertyOptional({ example: '(11) 90000-0000', nullable: true })
  @Transform(digitsOnlyOrNull)
  @ValidateIf(isPresent)
  @IsString({ message: 'Informe um telefone com DDD.' })
  @Matches(/^\d{10,11}$/, { message: 'Informe um telefone com DDD (10 ou 11 dígitos).' })
  phone?: string | null;

  @ApiPropertyOptional({ example: '1990-04-18', nullable: true, description: 'YYYY-MM-DD, entre 1900 e hoje.' })
  @Transform(({ value }: { value: unknown }) => (value === '' ? null : value))
  @ValidateIf(isPresent)
  @IsBirthDate()
  birthDate?: string | null;
}

export class PersonalDataResponseDto {
  @ApiProperty() name: string;
  @ApiProperty({ description: 'E-mail de acesso (muda por PATCH /me/email).' }) email: string;
  @ApiProperty({ example: '00000000000', description: 'Fixo; não muda pela conta.' }) cpf: string;
  @ApiPropertyOptional({ nullable: true, example: '11900000000' }) phone: string | null;
  @ApiPropertyOptional({ nullable: true, example: '1990-04-18' }) birthDate: string | null;
  @ApiProperty({ description: 'Quantas clínicas atendem o paciente (todas recebem as alterações).' }) clinics: number;
}

export class ChangeEmailDto {
  @ApiProperty({ example: 'novo@email.test' })
  @Transform(trimLower)
  @IsString({ message: 'Informe o novo e-mail.' })
  @IsNotEmpty({ message: 'Informe o novo e-mail.' })
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres.' })
  newEmail: string;

  @ApiProperty({ description: 'Senha atual, para confirmar que é o dono da conta.' })
  @IsString({ message: 'Informe a sua senha.' })
  @IsNotEmpty({ message: 'Informe a sua senha.' })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: 'Senha incorreta.' })
  password: string;
}

export class EmailResponseDto {
  @ApiProperty() email: string;
}

/** Nome da própria conta (qualquer perfil). Para o paciente, o nome dos cadastros nas clínicas acompanha (D19). */
export class UpdateProfileDto {
  @ApiProperty({ example: 'Dra. Mariana Costa', maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Informe o seu nome.' })
  @IsNotEmpty({ message: 'Informe o seu nome.' })
  @MaxLength(120, { message: 'O nome deve ter no máximo 120 caracteres.' })
  name: string;
}

export class ProfileResponseDto {
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Quando a foto mudou (null = sem foto).' })
  photoUpdatedAt: string | null;
}

export class ChangePasswordDto {
  @ApiProperty({ description: 'Senha atual.' })
  @IsString({ message: 'Informe a senha atual.' })
  @IsNotEmpty({ message: 'Informe a senha atual.' })
  @MaxLength(PASSWORD_MAX_LENGTH, { message: 'Senha atual incorreta.' })
  currentPassword: string;

  @ApiProperty({ example: 'novaSenha123', description: 'Mesmas regras do cadastro: 8+ caracteres, letras e números.' })
  @IsStrongPassword()
  newPassword: string;
}

export class PhotoUploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'JPG, PNG ou WebP de até 5 MB (o front já reduz para 256×256).' })
  file: unknown;
}
