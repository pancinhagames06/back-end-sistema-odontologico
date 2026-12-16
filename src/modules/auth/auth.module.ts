import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { AppConfig } from '../../config/configuration';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MailModule } from '../mail/mail.module';
import { PasswordResetService } from './password-reset.service';
import { SessionsService } from './sessions.service';

@Module({
  imports: [
    MailModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => {
        const { secret, expiresIn } = config.get('jwt', { infer: true });
        return {
          secret,
          signOptions: { algorithm: 'HS256', expiresIn: expiresIn as `${number}${'s' | 'm' | 'h' | 'd'}` },
          // Só HS256: recusa "alg: none" e troca de algoritmo.
          verifyOptions: { algorithms: ['HS256'] },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionsService, PasswordResetService],
  exports: [JwtModule, SessionsService],
})
export class AuthModule {}
