import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import {
  AdminReportListResponseDto,
  CreateReportDto,
  ListAdminReportsQueryDto,
  ListReportsQueryDto,
  ReportDetailDto,
  ReportListResponseDto,
  UpdateReportDto,
} from './dto/report.dto';
import { ReportsService } from './reports.service';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Relatórios (dentista)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE (só dentista) ou REPORT_NOT_AUTHOR (R7).' })
@Roles(UserRole.Dentist)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Relatórios da clínica', description: 'Mais recentes primeiro. Sem o conteúdo clínico (use o detalhe).' })
  @ApiOkResponse({ type: ReportListResponseDto })
  list(@Query() query: ListReportsQueryDto): Promise<ReportListResponseDto> {
    return this.reports.list(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Criar relatório',
    description: 'Exige contractSigned = true (R9). Avulso ou ligado a procedimento em andamento do mesmo paciente (R10, R17).',
  })
  @ApiCreatedResponse({ type: ReportDetailDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  create(@Body() dto: CreateReportDto, @Req() req: Request): Promise<ReportDetailDto> {
    return this.reports.create(dto, req.ip ?? null);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Ler relatório', description: 'Qualquer dentista da clínica (R6). Cada leitura fica na auditoria (D10).' })
  @ApiOkResponse({ type: ReportDetailDto })
  @ApiNotFoundResponse({ description: 'Inexistente ou de outra clínica.' })
  get(@Param('id', uuid) id: string, @Req() req: Request): Promise<ReportDetailDto> {
    return this.reports.get(id, req.ip ?? null);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar ou mudar o compartilhamento', description: 'Só o autor (R7). A assinatura é preservada (R9).' })
  @ApiOkResponse({ type: ReportDetailDto })
  update(@Param('id', uuid) id: string, @Body() dto: UpdateReportDto, @Req() req: Request): Promise<ReportDetailDto> {
    return this.reports.update(id, dto, req.ip ?? null);
  }
}

@ApiTags('Relatórios (admin)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só administrador ou recepcionista.' })
@Roles(UserRole.Admin, UserRole.Receptionist)
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOperation({
    summary: 'Relatórios da clínica (metadados)',
    description: 'Só metadados (R13): nunca o conteúdo nem as observações. Datas em YYYY-MM-DD no calendário de São Paulo.',
  })
  @ApiOkResponse({ type: AdminReportListResponseDto })
  list(@Query() query: ListAdminReportsQueryDto): Promise<AdminReportListResponseDto> {
    return this.reports.adminList(query);
  }
}
