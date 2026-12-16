import { Module } from '@nestjs/common';
import { DentistProfilesRepository } from './dentist-profiles.repository';

@Module({ providers: [DentistProfilesRepository], exports: [DentistProfilesRepository] })
export class UsersModule {}
