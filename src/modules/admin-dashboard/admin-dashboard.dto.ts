import { ApiProperty } from '@nestjs/swagger';

class ClinicInfo {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() tradeName: string;
  @ApiProperty({ example: '12.ABC.345/01DE-35' }) cnpjFormatted: string;
}

class ActiveInactive {
  @ApiProperty() active: number;
  @ApiProperty() inactive: number;
}

class Accounts {
  @ApiProperty({ type: ActiveInactive }) admins: ActiveInactive;
  @ApiProperty({ type: ActiveInactive }) dentists: ActiveInactive;
  @ApiProperty({ type: ActiveInactive }) receptionists: ActiveInactive;
  @ApiProperty({ type: ActiveInactive }) clients: ActiveInactive;
  @ApiProperty({ description: 'Contas ativas no total (admins + dentistas + recepcionistas + clientes).' }) active: number;
}

class Patients {
  @ApiProperty() total: number;
  @ApiProperty({ description: 'Com conta de acesso.' }) withAccess: number;
  @ApiProperty({ description: 'Sem conta de acesso (D20: a recepção pode criar).' }) withoutAccess: number;
  @ApiProperty({ description: 'Ainda sem anamnese registrada.' }) withoutAnamnesis: number;
}

class Procedures {
  @ApiProperty() inProgress: number;
  @ApiProperty() completed: number;
}

class Reports {
  @ApiProperty() total: number;
  @ApiProperty() shared: number;
  @ApiProperty({ description: 'Criados nos últimos 30 dias.' }) last30Days: number;
}

/** Só números (R13): nenhum dado clínico, nome de paciente ou conteúdo. */
export class AdminDashboardDto {
  @ApiProperty({ type: ClinicInfo }) clinic: ClinicInfo;
  @ApiProperty({ type: Accounts }) accounts: Accounts;
  @ApiProperty({ type: Patients }) patients: Patients;
  @ApiProperty({ type: Procedures }) procedures: Procedures;
  @ApiProperty({ type: Reports }) reports: Reports;
}
