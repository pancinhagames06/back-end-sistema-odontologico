import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { AdminDashboardDto } from './admin-dashboard.dto';
import { AdminDashboardService } from './admin-dashboard.service';

@ApiTags('Painel do admin')
@ApiBearerAuth()
@ApiForbiddenResponse({ description: 'FORBIDDEN_ROLE: só administrador.' })
@Roles(UserRole.Admin)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboard: AdminDashboardService) {}

  @Get()
  @ApiOperation({
    summary: 'Números da clínica',
    description: 'Contas por cargo e status, pacientes (com/sem acesso e anamnese), procedimentos e relatórios. Para os relatórios recentes use GET /admin/reports?pageSize=5.',
  })
  @ApiOkResponse({ type: AdminDashboardDto })
  get(): Promise<AdminDashboardDto> {
    return this.dashboard.get();
  }
}
