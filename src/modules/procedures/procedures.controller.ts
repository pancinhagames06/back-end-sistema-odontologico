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
  CreateProcedureDto,
  ListProceduresQueryDto,
  ProcedureDetailDto,
  ProcedureListResponseDto,
  UpdateProcedureDto,
  UpdateProcedureStatusDto,
} from './dto/procedure.dto';
import { ProceduresService } from './procedures.service';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Procedimentos (dentista)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE (só dentista) ou PROCEDURE_NOT_RESPONSIBLE (R16).' })
@Roles(UserRole.Dentist)
@Controller('procedures')
export class ProceduresController {
  constructor(private readonly procedures: ProceduresService) {}

  @Get()
  @ApiOperation({ summary: 'Procedimentos da clínica', description: 'Em andamento primeiro; depois os mais recentes (R15).' })
  @ApiOkResponse({ type: ProcedureListResponseDto })
  list(@Query() query: ListProceduresQueryDto): Promise<ProcedureListResponseDto> {
    return this.procedures.list(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Criar procedimento',
    description: 'Exige contractSigned = true (R14). Nasce em andamento, com o dentista logado como responsável.',
  })
  @ApiCreatedResponse({ type: ProcedureDetailDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR (inclui contrato não confirmado e paciente de outra clínica).' })
  create(@Body() dto: CreateProcedureDto, @Req() req: Request): Promise<ProcedureDetailDto> {
    return this.procedures.create(dto, req.ip ?? null);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe do procedimento' })
  @ApiOkResponse({ type: ProcedureDetailDto })
  @ApiNotFoundResponse({ description: 'Inexistente ou de outra clínica.' })
  get(@Param('id', uuid) id: string): Promise<ProcedureDetailDto> {
    return this.procedures.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Editar nome e descrição', description: 'Só o dentista responsável (R16).' })
  @ApiOkResponse({ type: ProcedureDetailDto })
  update(@Param('id', uuid) id: string, @Body() dto: UpdateProcedureDto, @Req() req: Request): Promise<ProcedureDetailDto> {
    return this.procedures.update(id, dto, req.ip ?? null);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Concluir ou reabrir', description: 'Só o dentista responsável (R16). Concluído não aceita relatórios (R17).' })
  @ApiOkResponse({ type: ProcedureDetailDto })
  setStatus(@Param('id', uuid) id: string, @Body() dto: UpdateProcedureStatusDto, @Req() req: Request): Promise<ProcedureDetailDto> {
    return this.procedures.setStatus(id, dto.status, req.ip ?? null);
  }
}
