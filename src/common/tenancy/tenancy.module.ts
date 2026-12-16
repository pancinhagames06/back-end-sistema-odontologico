import { Global, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { RequestContextMiddleware } from './request-context.middleware';
import { TenantContextResolver } from './tenant-context.resolver';

@Global()
@Module({ providers: [TenantContextResolver], exports: [TenantContextResolver] })
export class TenancyModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Um escopo de contexto isolado por requisição, para todas as rotas.
    consumer.apply(RequestContextMiddleware).forRoutes('{*path}');
  }
}
