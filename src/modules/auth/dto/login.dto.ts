import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { IsStrongPassword, PASSWORD_MAX_LENGTH } from '../../../common/validators/password';

const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

export class LoginDto {
  @ApiProperty({ example: 'camila@sorrisocentral.com.br' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'Informe um e-mail válido.' })
  email: string;

  @ApiProperty({ example: 'senhaForte123' })
  @IsString({ message: 'Informe sua senha.' })
  @IsNotEmpty({ message: 'Informe sua senha.' })
  // Sem regra de força no login (só no cadastro). O teto evita payloads enormes no Argon2.
  @MaxLength(PASSWORD_MAX_LENGTH, { message: 'E-mail ou senha incorretos.' })
  password: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'camila@sorrisocentral.com.br' })
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'Informe um e-mail válido.' })
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token do link recebido por e-mail.' })
  @IsString({ message: 'Link de redefinição inválido.' })
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'Link de redefinição inválido.' })
  token: string;

  @ApiProperty({ example: 'novaSenha123', description: 'Mínimo de 8 caracteres, com letras e números.' })
  @IsStrongPassword()
  password: string;
}
