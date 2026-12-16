import { Controller, Get, Query } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { Roles } from '../../src/common/decorators/roles.decorator';
import { RequestContextStore } from '../../src/common/tenancy/request-context';
import { UserRole } from '../../src/modules/users/entities/user.entity';
import { PatientsRepository } from '../../src/modules/patients/patients.repository';

/** SOMENTE PARA TESTES: rotas protegidas que expõem o contexto da requisição. Não faz parte da aplicação. */
@Controller('__probe')
export class ProbeController {
  private readonly patients: PatientsRepository;

  constructor(dataSource: DataSource) {
    this.patients = new PatientsRepository(dataSource);
  }

  @Get('admin-only')
  @Roles(UserRole.Admin)
  adminOnly() {
    return { ok: true };
  }

  @Get('staff')
  @Roles(UserRole.Admin, UserRole.Dentist)
  staff() {
    return { ok: true };
  }

  /** Contexto lido DEPOIS de uma espera: prova que requisições simultâneas não se misturam. */
  @Get('context')
  async context(@Query('delay') delay = '0') {
    await sleep(Number(delay));
    const ctx = RequestContextStore.require();
    const patients = ctx.companyId ? await this.patients.find() : [];
    await sleep(Number(delay) / 2);
    return {
      userId: ctx.userId,
      companyId: RequestContextStore.require().companyId,
      patientCompanies: [...new Set(patients.map((p) => p.companyId))],
    };
  }
}
