import { Module } from '@nestjs/common';
import { ProceduresRepository } from './procedures.repository';

@Module({ providers: [ProceduresRepository], exports: [ProceduresRepository] })
export class ProceduresModule {}
