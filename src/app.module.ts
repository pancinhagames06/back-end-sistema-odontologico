import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import configuration, { AppConfig } from './config/configuration';
import { validateEnv } from './config/validation';
import { StorageModule } from './common/storage/storage.module';
import { SecurityModule } from './common/security/security.module';
import { DatabaseModule } from './database/database.module';
import { TenancyModule } from './common/tenancy/tenancy.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { AuditModule } from './modules/audit/audit.module';
import { AccountModule } from './modules/account/account.module';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { ClientPortalModule } from './modules/client-portal/client-portal.module';
import { AuthModule } from './modules/auth/auth.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { ContractTemplatesModule } from './modules/contract-templates/contract-templates.module';
import { PatientsModule } from './modules/patients/patients.module';
import { ProceduresModule } from './modules/procedures/procedures.module';
import { ReportsModule } from './modules/reports/reports.module';
import { UsersModule } from './modules/users/users.module';
import { HealthModule } from './modules/health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.ENV_FILE ?? '.env',
      load: [configuration],
      validate: validateEnv,
      cache: true,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const { ttlMs, limit } = config.get('throttle', { infer: true });
        return [{ name: 'default', ttl: ttlMs, limit }];
      },
    }),
    SecurityModule,
    StorageModule,
    DatabaseModule,
    TenancyModule,
    AuditModule,
    AuthModule,
    AccountModule,
    HealthModule,
    CompaniesModule,
    UsersModule,
    PatientsModule,
    ProceduresModule,
    ReportsModule,
    ContractTemplatesModule,
    ClientPortalModule,
    AdminDashboardModule,
  ],
  // Ordem dos guards globais: limite de requisições -> autenticação (JWT + contexto) -> perfil.
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
