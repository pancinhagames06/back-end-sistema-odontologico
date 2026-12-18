import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Put, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AnamnesisInputDto, AnamnesisResponseDto } from './dto/anamnesis.dto';
import { ListPatientsQueryDto, PatientListResponseDto, PatientResponseDto } from './dto/patient.dto';
import { PatientsService } from './patients.service';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Pacientes e anamnese (dentista)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só dentista (admin e cliente nunca veem anamnese, R4).' })
@Roles(UserRole.Dentist)
@Controller('patients')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @ApiOperation({ summary: 'Buscar pacientes da clínica', description: 'Ordem: nome. Só pacientes da clínica do dentista (R1).' })
  @ApiOkResponse({ type: PatientListResponseDto })
  list(@Query() query: ListPatientsQueryDto): Promise<PatientListResponseDto> {
    return this.patients.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Dados do paciente' })
  @ApiOkResponse({ type: PatientResponseDto })
  @ApiNotFoundResponse({ description: 'Inexistente ou de outra clínica.' })
  get(@Param('id', uuid) id: string): Promise<PatientResponseDto> {
    return this.patients.get(id);
  }

  @Get(':id/anamnesis')
  @ApiOperation({ summary: 'Anamnese da clínica', description: 'Cada leitura fica na auditoria (D10).' })
  @ApiOkResponse({ type: AnamnesisResponseDto })
  @ApiNotFoundResponse({ description: 'NOT_FOUND (paciente) ou ANAMNESIS_NOT_FOUND (ainda não registrada).' })
  getAnamnesis(@Param('id', uuid) id: string, @Req() req: Request): Promise<AnamnesisResponseDto> {
    return this.patients.getAnamnesis(id, req.ip ?? null);
  }

  @Put(':id/anamnesis')
  @ApiOperation({ summary: 'Registrar ou atualizar a anamnese', description: 'Substitui a anamnese inteira da clínica.' })
  @ApiOkResponse({ type: AnamnesisResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  saveAnamnesis(@Param('id', uuid) id: string, @Body() dto: AnamnesisInputDto, @Req() req: Request): Promise<AnamnesisResponseDto> {
    return this.patients.saveAnamnesis(id, dto, req.ip ?? null);
  }
}
