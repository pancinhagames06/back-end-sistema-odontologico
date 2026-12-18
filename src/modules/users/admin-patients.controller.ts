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
  CreatePatientAccessDto,
  CreatePatientAccessResponseDto,
  ListAdminPatientsQueryDto,
} from './dto/admin-patient.dto';
import { UserRole } from './entities/user.entity';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Pacientes (recepção / admin)')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só administrador.' })
@Roles(UserRole.Admin)
@Controller('admin/patients')
export class AdminPatientsController {
  constructor(private readonly adminPatients: AdminPatientsService) {}

  @Get()
  @ApiOperation({
    summary: 'Pacientes da clínica (dados mínimos)',
    description:
      'Para a recepção saber se o paciente já está cadastrado (D20): nome, CPF mascarado e se tem acesso. Para ' +
      'cadastrar um paciente novo, use POST /users com cargo cliente.',
  })
  @ApiOkResponse({ type: AdminPatientListResponseDto })
  list(@Query() query: ListAdminPatientsQueryDto): Promise<AdminPatientListResponseDto> {
    return this.adminPatients.list(query);
  }

  @Post(':id/access')
  @ApiOperation({
    summary: 'Criar acesso para um paciente já cadastrado',
    description: 'Cria a conta de login com os dados do cadastro. O admin define a senha inicial.',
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
