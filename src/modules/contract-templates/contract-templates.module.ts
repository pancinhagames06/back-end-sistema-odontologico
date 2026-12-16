import { Module } from '@nestjs/common';
import { ContractTemplatesRepository } from './contract-templates.repository';

@Module({ providers: [ContractTemplatesRepository], exports: [ContractTemplatesRepository] })
export class ContractTemplatesModule {}
