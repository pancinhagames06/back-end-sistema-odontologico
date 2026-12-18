import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { searchText } from '../../../common/dto/transforms';

/**
 * Pacientes do dentista (leitura). O cadastro é feito pela recepção/admin (D20), em POST /users (cliente).
 */
export class ListPatientsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Nome ou e-mail (sem diferenciar maiúsculas e acentos) ou parte do CPF (com ou sem pontuação).',
  })
  @IsOptional()
  @Transform(searchText)
  @IsString()
  @MaxLength(100, { message: 'A busca deve ter no máximo 100 caracteres.' })
  q?: string;
}

export class PatientResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() email: string;
  @ApiProperty({ example: '00000000000', description: 'Sem máscara' }) cpf: string;
  @ApiPropertyOptional({ nullable: true, example: '11900000000' }) phone: string | null;
  @ApiPropertyOptional({ nullable: true, example: '1990-04-18' }) birthDate: string | null;
  @ApiProperty({ description: 'A clínica já registrou a anamnese deste paciente.' }) hasAnamnesis: boolean;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class PatientListResponseDto {
  @ApiProperty({ type: [PatientResponseDto] }) data: PatientResponseDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
