import { Module } from '@nestjs/common';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';

/** Conta do próprio usuário (/me). Senha e foto entram aqui na etapa da conta. */
@Module({ controllers: [AccountController], providers: [AccountService] })
export class AccountModule {}
