import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { ProfilePhotoService } from './profile-photo.service';

/** Conta do próprio usuário (/me): perfil, e-mail, senha, foto e (paciente) dados pessoais. */
@Module({
  imports: [AuthModule],
  controllers: [AccountController],
  providers: [AccountService, ProfilePhotoService],
  exports: [ProfilePhotoService],
})
export class AccountModule {}
