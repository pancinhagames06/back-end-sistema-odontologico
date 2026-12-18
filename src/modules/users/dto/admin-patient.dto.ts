import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { searchText, trimLower } from '../../../common/dto/transforms';
import { IsStrongPassword } from '../../../common/validators/password';

export const ACCESS_FILTERS = ['with', 'without'] as const;

export class ListAdminPatientsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Nome (sem diferenciar maiúsculas e acentos) ou parte do CPF.' })
  @IsOptional()
  @Transform(searchText)
  @IsString()
  @MaxLength(100, { message: 'A busca deve ter no máximo 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ enum: ACCESS_FILTERS, description: 'with = tem conta de acesso; without = ainda não tem.' })
  @IsOptional()
  @IsIn(ACCESS_FILTERS, { message: 'Filtro de acesso inválido.' })
  access?: (typeof ACCESS_FILTERS)[number];
}

/** Só o necessário para a recepção saber se o paciente já está cadastrado (D20, LGPD). */
export class AdminPatientDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ example: '***.456.789-**', description: 'CPF mascarado (só os dígitos do meio).' }) cpfMasked: string;
  @ApiProperty({ description: 'Já tem conta de acesso (login).' }) hasAccess: boolean;
  @ApiProperty() createdAt: string;
}

export class AdminPatientListResponseDto {
  @ApiProperty({ type: [AdminPatientDto] }) data: AdminPatientDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class CreatePatientAccessDto {
  @ApiProperty({ example: 'senhaForte123', description: 'Senha inicial (o paciente pode trocar depois).' })
  @IsStrongPassword()
  password: string;

  @ApiPropertyOptional({
    description:
      'E-mail de acesso. Vazio = usa o e-mail do cadastro. Informe só se o do cadastro já for usado por outra conta.',
  })
  @IsOptional()
  @Transform(trimLower)
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254, { message: 'O e-mail deve ter no máximo 254 caracteres.' })
  email?: string;
}

export class CreatePatientAccessResponseDto {
  @ApiProperty({ type: AdminPatientDto }) patient: AdminPatientDto;
  @ApiProperty({ description: 'A conta já existia (paciente de outra clínica) e foi só ligada (D18).' })
  linkedExistingAccount: boolean;
}
