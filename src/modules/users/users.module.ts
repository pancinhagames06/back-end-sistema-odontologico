import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module';
import { AuthModule } from '../auth/auth.module';
import { PatientsModule } from '../patients/patients.module';
import { AdminPatientsController } from './admin-patients.controller';
import { AdminPatientsService } from './admin-patients.service';
import { DentistProfilesRepository } from './dentist-profiles.repository';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule, PatientsModule, AccountModule],
  controllers: [UsersController, AdminPatientsController],
  providers: [DentistProfilesRepository, UsersService, AdminPatientsService],
  exports: [DentistProfilesRepository],
})
export class UsersModule {}
