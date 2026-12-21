import { Module } from '@nestjs/common';
import { ContractTemplatesController } from './contract-templates.controller';
import { ContractTemplatesRepository } from './contract-templates.repository';
import { ContractTemplatesService } from './contract-templates.service';

@Module({
  controllers: [ContractTemplatesController],
  providers: [ContractTemplatesRepository, ContractTemplatesService],
  exports: [ContractTemplatesRepository],
})
export class ContractTemplatesModule {}
