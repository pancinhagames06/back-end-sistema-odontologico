import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PatientsModule } from '../patients/patients.module';
import { DentistProfilesRepository } from './dentist-profiles.repository';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule, PatientsModule],
  controllers: [UsersController],
  providers: [DentistProfilesRepository, UsersService],
  exports: [DentistProfilesRepository],
})
export class UsersModule {}
