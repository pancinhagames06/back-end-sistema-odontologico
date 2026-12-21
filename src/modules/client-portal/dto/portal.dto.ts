import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, Matches } from 'class-validator';
import { PageMetaDto, PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ProcedureStatus } from '../../procedures/entities/procedure.entity';

/** Filtros de "Meus relatórios". Datas no calendário de São Paulo (YYYY-MM-DD). */
export class ListPortalReportsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida.' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida.' })
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'Dentista inválido.' })
  dentistId?: string;
}

class ClinicRef {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Clínica Sorriso' }) name: string;
}

class PortalDentist {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) specialty: string | null;
}

class PortalProcedure {
  @ApiProperty() title: string;
  @ApiProperty({ enum: ProcedureStatus }) status: ProcedureStatus;
}

export class PortalReportSummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() category: string;
  @ApiProperty({ type: ClinicRef }) clinic: ClinicRef;
  @ApiProperty({ type: PortalDentist }) dentist: PortalDentist;
  @ApiPropertyOptional({ type: PortalProcedure, nullable: true }) procedure: PortalProcedure | null;
  @ApiProperty({ isArray: true, example: ['16', '26'] }) teeth: string[];
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class PortalReportDetailDto extends PortalReportSummaryDto {
  @ApiProperty() assessment: string;
  @ApiPropertyOptional({ nullable: true }) observations: string | null;
}

export class PortalReportListResponseDto {
  @ApiProperty({ type: [PortalReportSummaryDto] }) data: PortalReportSummaryDto[];
  @ApiProperty({ type: PageMetaDto }) meta: PageMetaDto;
}

export class PortalDentistListDto {
  @ApiProperty({ type: [PortalDentist], description: 'Dentistas com relatório compartilhado comigo (filtro).' })
  data: PortalDentist[];
}
