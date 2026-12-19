import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { searchText, trim } from '../../../common/dto/transforms';
import { FDI_TEETH } from '../../../common/validators/teeth';
import { ProcedureStatus } from '../../procedures/entities/procedure.entity';

export const CONTRACT_REQUIRED_MESSAGE = 'Confirme que o contrato foi assinado pelo paciente para continuar.';
const TEXT_MAX = 5000;

const optionalText = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? null : text;
};
/** '' = consulta avulsa (como o select do front). */
const optionalId = ({ value }: { value: unknown }) => (value === '' ? null : value);
const present = (_: object, v: unknown) => v !== null && v !== undefined;

export class CreateReportDto {
  @ApiProperty({ format: 'uuid', description: 'Paciente da clínica do dentista.' })
  @IsUUID('4', { message: 'Escolha o paciente.' })
  patientId: string;

  @ApiProperty({ example: 'Avaliação inicial', maxLength: 120 })
  @Transform(trim)
  @IsString({ message: 'Informe o título do relatório.' })
  @IsNotEmpty({ message: 'Informe o título do relatório.' })
  @MaxLength(120, { message: 'Use no máximo 120 caracteres.' })
  title: string;

  @ApiProperty({ description: 'Conteúdo (avaliação) do atendimento.', maxLength: TEXT_MAX })
  @Transform(trim)
  @IsString({ message: 'Escreva o conteúdo do relatório.' })
  @IsNotEmpty({ message: 'Escreva o conteúdo do relatório.' })
  @MaxLength(TEXT_MAX, { message: `Use no máximo ${TEXT_MAX} caracteres.` })
  assessment: string;

  @ApiPropertyOptional({ nullable: true, maxLength: TEXT_MAX })
  @Transform(optionalText)
  @ValidateIf(present)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(TEXT_MAX, { message: `Use no máximo ${TEXT_MAX} caracteres.` })
  observations?: string | null;

  @ApiPropertyOptional({ enum: FDI_TEETH, isArray: true, description: 'Dentes FDI (R11).' })
  @IsOptional()
  @IsArray({ message: 'Lista de dentes inválida.' })
  @ArrayMaxSize(FDI_TEETH.length, { message: 'Lista de dentes inválida.' })
  @ArrayUnique({ message: 'Dente repetido.' })
  @IsString({ each: true, message: 'Dente inválido (use a numeração FDI, ex.: 11, 36).' })
  @Matches(/^[1-4][1-8]$/, { each: true, message: 'Dente inválido (use a numeração FDI, ex.: 11, 36).' })
  teeth: string[] = [];

  @ApiPropertyOptional({ default: false, description: 'Compartilhar com o paciente (aparece no portal).' })
  @IsOptional()
  @IsBoolean({ message: 'Informe se o relatório é compartilhado.' })
  sharedWithPatient: boolean = false;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Procedimento em andamento do paciente; vazio = consulta avulsa.' })
  @Transform(optionalId)
  @ValidateIf(present)
  @IsUUID('4', { message: 'Escolha um procedimento em andamento deste paciente.' })
  procedureId?: string | null;

  @ApiProperty({ example: true, description: 'O paciente assinou o contrato (R9). Precisa ser true.' })
  @IsDefined({ message: CONTRACT_REQUIRED_MESSAGE })
  @Equals(true, { message: CONTRACT_REQUIRED_MESSAGE })
  contractSigned: boolean;
}

/** PATCH (só o autor, R7): só os campos enviados mudam. A assinatura é preservada (R9). */
export class UpdateReportDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Informe o título do relatório.' })
  @IsNotEmpty({ message: 'Informe o título do relatório.' })
  @MaxLength(120, { message: 'Use no máximo 120 caracteres.' })
  title?: string;

  @ApiPropertyOptional({ maxLength: TEXT_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Escreva o conteúdo do relatório.' })
  @IsNotEmpty({ message: 'Escreva o conteúdo do relatório.' })
  @MaxLength(TEXT_MAX, { message: `Use no máximo ${TEXT_MAX} caracteres.` })
  assessment?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: TEXT_MAX, description: '"" ou null apagam.' })
  @Transform(optionalText)
  @ValidateIf(present)
  @IsString({ message: 'Texto inválido.' })
  @MaxLength(TEXT_MAX, { message: `Use no máximo ${TEXT_MAX} caracteres.` })
  observations?: string | null;

  @ApiPropertyOptional({ enum: FDI_TEETH, isArray: true })
  @IsOptional()
  @IsArray({ message: 'Lista de dentes inválida.' })
  @ArrayMaxSize(FDI_TEETH.length, { message: 'Lista de dentes inválida.' })
  @ArrayUnique({ message: 'Dente repetido.' })
  @IsString({ each: true, message: 'Dente inválido (use a numeração FDI, ex.: 11, 36).' })
  @Matches(/^[1-4][1-8]$/, { each: true, message: 'Dente inválido (use a numeração FDI, ex.: 11, 36).' })
  teeth?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'Informe se o relatório é compartilhado.' })
  sharedWithPatient?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Trocar de procedimento (precisa estar em andamento) ou null/"" para consulta avulsa. O vínculo atual continua válido mesmo concluído (R10).',
  })
  @Transform(optionalId)
  @ValidateIf(present)
  @IsUUID('4', { message: 'Escolha um procedimento em andamento deste paciente.' })
  procedureId?: string | null;
}

export class ListReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Título do relatório ou nome do paciente.' })
  @IsOptional()
  @Transform(searchText)
  @IsString()
  @MaxLength(100, { message: 'A busca deve ter no máximo 100 caracteres.' })
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'Paciente inválido.' })
  patientId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'Procedimento inválido.' })
  procedureId?: string;
}

/** Filtros da tela Admin › Relatórios. Datas no calendário de São Paulo (YYYY-MM-DD). */
export class ListAdminReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'Paciente inválido.' })
  patientId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'Dentista inválido.' })
  dentistId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida.' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida.' })
  to?: string;

  @ApiPropertyOptional({ enum: ['yes', 'no'] })
  @IsOptional()
  @IsIn(['yes', 'no'], { message: 'Use yes ou no.' })
  shared?: 'yes' | 'no';
}

class PersonRef {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

class ProcedureRef {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: ProcedureStatus }) status: ProcedureStatus;
}

class ContractInfo {
  @ApiProperty() signedAt: string;
  @ApiPropertyOptional({ nullable: true }) templateName: string | null;
}

/** Metadados: o que o admin vê (R13). Nunca o conteúdo clínico. */
export class ReportMetadataDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ example: 'Atendimento', description: 'Definida pelo servidor (D14).' }) category: string;
  @ApiProperty({ type: PersonRef }) patient: PersonRef;
  @ApiProperty({ type: PersonRef, description: 'Autor (dentista responsável).' }) dentist: PersonRef;
  @ApiPropertyOptional({ type: ProcedureRef, nullable: true }) procedure: ProcedureRef | null;
  @ApiProperty({ isArray: true, example: ['16', '26'] }) teeth: string[];
  @ApiProperty() sharedWithPatient: boolean;
  @ApiProperty() contractSignedAt: string;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class ReportSummaryDto extends ReportMetadataDto {
  @ApiProperty({ description: 'Sou o autor (posso editar e mudar o compartilhamento, R7).' }) isAuthor: boolean;
}

export class ReportDetailDto extends ReportSummaryDto {
  @ApiProperty() assessment: string;
  @ApiPropertyOptional({ nullable: true }) observations: string | null;
  @ApiProperty({ type: ContractInfo }) contract: ContractInfo;
}

export class ReportListResponseDto {
  @ApiProperty({ type: [ReportSummaryDto] }) data: ReportSummaryDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class AdminReportListResponseDto {
  @ApiProperty({ type: [ReportMetadataDto] }) data: ReportMetadataDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}
