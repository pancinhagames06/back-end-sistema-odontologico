import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfig } from '../config/configuration';
import { DatabaseTimezoneCheck } from './database-timezone.check';
import { buildTypeOrmOptions } from './typeorm.options';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppConfig, true>) => buildTypeOrmOptions(config.get('database', { infer: true })),
    }),
  ],
  providers: [DatabaseTimezoneCheck],
})
export class DatabaseModule {}
