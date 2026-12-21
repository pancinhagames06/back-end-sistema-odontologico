import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminPatientsService } from './admin-patients.service';
import {
  AdminPatientListResponseDto,
  CreateAdminPatientDto,
  CreateAdminPatientResponseDto,
  CreatePatientAccessDto,
  CreatePatientAccessResponseDto,
  ListAdminPatientsQueryDto,
} from './dto/admin-patient.dto';
import { UserRole } from './entities/user.entity';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Pacientes (recepção / admin)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só administrador ou recepcionista.' })
@Roles(UserRole.Admin, UserRole.Receptionist)
@Controller('admin/patients')
export class AdminPatientsController {
  constructor(private readonly adminPatients: AdminPatientsService) {}

  @Get()
  @ApiOperation({
    summary: 'Pacientes da clínica (dados mínimos)',
    description:
      'Para a recepção saber se o paciente já está cadastrado (D20): nome, CPF mascarado e se tem acesso. Para ' +
      'cadastrar um paciente novo, use POST /admin/patients.',
  })
  @ApiOkResponse({ type: AdminPatientListResponseDto })
  list(@Query() query: ListAdminPatientsQueryDto): Promise<AdminPatientListResponseDto> {
    return this.adminPatients.list(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Cadastrar paciente (com acesso)',
    description:
      'Recepção ou admin cadastram o paciente antes da consulta (D20/D21), já com a conta de login. Se o CPF já tem ' +
      'conta em outra clínica, a conta é só ligada e a senha enviada é ignorada (D18).',
  })
  @ApiCreatedResponse({ type: CreateAdminPatientResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  @ApiConflictResponse({ description: 'PATIENT_CPF_TAKEN ou USER_EMAIL_TAKEN.' })
  create(@Body() dto: CreateAdminPatientDto, @Req() req: Request): Promise<CreateAdminPatientResponseDto> {
    return this.adminPatients.create(dto, req.ip ?? null);
  }

  @Post(':id/access')
  @ApiOperation({
    summary: 'Criar acesso para um paciente já cadastrado',
    description: 'Cria a conta de login com os dados do cadastro. Quem cadastra (recepção ou admin) define a senha inicial.',
  })
  @ApiCreatedResponse({ type: CreatePatientAccessResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR' })
  @ApiNotFoundResponse({ description: 'Paciente inexistente ou de outra clínica.' })
  @ApiConflictResponse({ description: 'PATIENT_HAS_ACCOUNT ou USER_EMAIL_TAKEN (informe outro e-mail de acesso).' })
  createAccess(
    @Param('id', uuid) id: string,
    @Body() dto: CreatePatientAccessDto,
    @Req() req: Request,
  ): Promise<CreatePatientAccessResponseDto> {
    return this.adminPatients.createAccess(id, dto, req.ip ?? null);
  }
}
