import { Module } from '@nestjs/common';
import { ClientPortalController } from './client-portal.controller';
import { ClientPortalService } from './client-portal.service';

/** Portal do cliente (ADR-0002): leitura entre clínicas, centralizada aqui. */
@Module({ controllers: [ClientPortalController], providers: [ClientPortalService] })
export class ClientPortalModule {}
