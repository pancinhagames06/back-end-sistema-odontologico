import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { ClientPortalService } from './client-portal.service';
import { ListPortalReportsQueryDto, PortalDentistListDto, PortalReportDetailDto, PortalReportListResponseDto } from './dto/portal.dto';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Portal do cliente')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só cliente.' })
@Roles(UserRole.Client)
@Controller('portal')
export class ClientPortalController {
  constructor(private readonly portal: ClientPortalService) {}

  @Get('reports')
  @ApiOperation({
    summary: 'Meus relatórios',
    description: 'Relatórios compartilhados comigo, de todas as clínicas que me atendem (R12). Mais recentes primeiro.',
  })
  @ApiOkResponse({ type: PortalReportListResponseDto })
  list(@Query() query: ListPortalReportsQueryDto): Promise<PortalReportListResponseDto> {
    return this.portal.list(query);
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'Ler um relatório meu', description: 'Cada leitura fica na auditoria da clínica (D10).' })
  @ApiOkResponse({ type: PortalReportDetailDto })
  @ApiNotFoundResponse({ description: 'Mesma resposta para inexistente, de outro paciente ou não compartilhado (R12).' })
  get(@Param('id', uuid) id: string, @Req() req: Request): Promise<PortalReportDetailDto> {
    return this.portal.get(id, req.ip ?? null);
  }

  @Get('dentists')
  @ApiOperation({ summary: 'Dentistas dos meus relatórios', description: 'Opções do filtro "Dentista".' })
  @ApiOkResponse({ type: PortalDentistListDto })
  dentists(): Promise<PortalDentistListDto> {
    return this.portal.dentists();
  }
}
