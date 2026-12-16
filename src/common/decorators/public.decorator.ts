import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca uma rota como pública (sem token). A partir da Etapa 5, o guard JWT será global e
 * só deixará passar sem autenticação as rotas marcadas com este decorator.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
