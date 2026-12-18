import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsDefined, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { searchText, trim } from '../../../common/dto/transforms';
import { ProcedureStatus } from '../entities/procedure.entity';

export const CONTRACT_REQUIRED_MESSAGE = 'Confirme que o contrato foi assinado pelo paciente para continuar.';

const optionalText = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
};

export class CreateProcedureDto {
  @ApiProperty({ format: 'uuid', description: 'Paciente da clínica do dentista.' })
  @IsUUID('4', { message: 'Escolha o paciente.' })
  patientId: string;

  @ApiProperty({ example: 'Tratamento ortodôntico', maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Informe o nome do procedimento.' })
  @IsNotEmpty({ message: 'Informe o nome do procedimento.' })
  @MaxLength(120, { message: 'Use no máximo 120 caracteres.' })
  title: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000 })
  @Transform(optionalText)
  @ValidateIf((_: object, v: unknown) => v !== null && v !== undefined)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(2000, { message: 'Use no máximo 2000 caracteres.' })
  description?: string | null;

  @ApiProperty({ description: 'O paciente assinou o contrato (R14). Precisa ser true.', example: true })
  @IsDefined({ message: CONTRACT_REQUIRED_MESSAGE })
  @Equals(true, { message: CONTRACT_REQUIRED_MESSAGE })
  contractSigned: boolean;
}

/** Só nome e descrição. Paciente, dentista, clínica, datas e assinatura nunca mudam por aqui. */
export class UpdateProcedureDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Informe o nome do procedimento.' })
  @IsNotEmpty({ message: 'Informe o nome do procedimento.' })
  @MaxLength(120, { message: 'Use no máximo 120 caracteres.' })
  title?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 2000, description: '"" ou null apagam.' })
  @Transform(optionalText)
  @ValidateIf((_: object, v: unknown) => v !== null && v !== undefined)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(2000, { message: 'Use no máximo 2000 caracteres.' })
  description?: string | null;
}

export class UpdateProcedureStatusDto {
  @ApiProperty({ enum: ProcedureStatus, description: 'completed = concluir; in_progress = reabrir.' })
  @IsIn(Object.values(ProcedureStatus), { message: 'Status inválido.' })
  status: ProcedureStatus;
}

export class ListProceduresQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Nome do procedimento ou do paciente (sem diferenciar maiúsculas e acentos).' })
  @IsOptional()
  @Transform(searchText)
  @IsString()
  @MaxLength(100, { message: 'A busca deve ter no máximo 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ enum: ProcedureStatus })
  @IsOptional()
  @IsIn(Object.values(ProcedureStatus), { message: 'Status inválido.' })
  status?: ProcedureStatus;

  @ApiPropertyOptional({ format: 'uuid', description: 'Só os procedimentos deste paciente.' })
  @IsOptional()
  @IsUUID('4', { message: 'Paciente inválido.' })
  patientId?: string;

  @ApiPropertyOptional({ description: 'true = só os procedimentos de que sou responsável.' })
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Use true ou false.' })
  mine?: 'true' | 'false';
}

class PersonRef {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

class ContractInfo {
  @ApiProperty({ description: 'Quando o dentista confirmou a assinatura (registrado pelo servidor).' }) signedAt: string;
  @ApiPropertyOptional({ nullable: true, description: 'Nome do PDF do contrato padrão do dentista naquele momento.' })
  templateName: string | null;
}

export class ProcedureSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: ProcedureStatus }) status: ProcedureStatus;
  @ApiProperty({ type: PersonRef }) patient: PersonRef;
  @ApiProperty({ type: PersonRef, description: 'Dentista responsável.' }) dentist: PersonRef;
  @ApiProperty({ description: 'Sou o dentista responsável (posso editar, concluir e reabrir).' }) isResponsible: boolean;
  @ApiProperty() reportCount: number;
  @ApiProperty() createdAt: string;
  @ApiPropertyOptional({ nullable: true }) completedAt: string | null;
}

export class ProcedureDetailDto extends ProcedureSummaryDto {
  @ApiPropertyOptional({ nullable: true }) description: string | null;
  @ApiProperty({ type: ContractInfo }) contract: ContractInfo;
  @ApiProperty({ description: 'Aceita novos relatórios (em andamento, R15/R17).' }) acceptsReports: boolean;
  @ApiProperty() updatedAt: string;
}

export class ProcedureListResponseDto {
  @ApiProperty({ type: [ProcedureSummaryDto] }) data: ProcedureSummaryDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
