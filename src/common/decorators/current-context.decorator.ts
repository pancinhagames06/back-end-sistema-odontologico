import { createParamDecorator } from '@nestjs/common';
import { RequestContextStore, type RequestContext } from '../tenancy/request-context';

/** Injeta o contexto da requisição autenticada (usuário, perfil, clínica) no handler. */
export const CurrentContext = createParamDecorator((): RequestContext => RequestContextStore.require());
