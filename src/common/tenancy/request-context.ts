import { AsyncLocalStorage } from 'node:async_hooks';
import type { UserRole } from '../../modules/users/entities/user.entity';

/**
 * Quem está fazendo a requisição. Montado SOMENTE no servidor, a partir do usuário autenticado e dos seus
 * vínculos no banco (TenantContextResolver) — nunca de company_id enviado no corpo, query ou cabeçalho.
 */
export interface RequestContext {
  readonly userId: string;
  readonly role: UserRole;
  /** Clínica ativa (admin/dentista). null para o cliente, cujo escopo é patientIds. */
  readonly companyId: string | null;
  /** Cadastros de paciente da conta do cliente (portal). Vazio para admin/dentista. */
  readonly patientIds: readonly string[];
  /** Sessão de login (claim "sid") da requisição autenticada. */
  readonly sessionId?: string;
}

/** Erro de programação: código de dados de clínica rodou sem contexto. Vira 500 (nunca libera acesso). */
export class MissingRequestContextError extends Error {
  constructor(what = 'contexto da requisição') {
    super(`Operação exige ${what}, mas nenhum foi definido.`);
    this.name = 'MissingRequestContextError';
  }
}

/** Tentativa de ler/gravar dados de outra clínica pelo repositório com escopo. Vira 500 e é logada. */
export class TenantViolationError extends Error {
  constructor(message = 'Tentativa de acessar dados de outra clínica.') {
    super(message);
    this.name = 'TenantViolationError';
  }
}

/** Recipiente por requisição. O contexto é definido uma única vez (pelo guard de autenticação). */
interface Holder {
  context?: RequestContext;
}

const storage = new AsyncLocalStorage<Holder>();

function freeze(ctx: RequestContext): RequestContext {
  return Object.freeze({ ...ctx, patientIds: Object.freeze([...ctx.patientIds]) });
}

export const RequestContextStore = {
  /** Abre um escopo vazio (middleware HTTP). O guard preenche depois com set(). */
  enter<T>(fn: () => T): T {
    return storage.run({}, fn);
  },

  /** Executa fn já com o contexto definido (jobs, testes). */
  run<T>(ctx: RequestContext, fn: () => T): T {
    return storage.run({ context: freeze(ctx) }, fn);
  },

  /** Define o contexto da requisição atual. Só pode ser chamado uma vez por escopo. */
  set(ctx: RequestContext): void {
    const holder = storage.getStore();
    if (!holder) throw new MissingRequestContextError('um escopo de requisição (middleware)');
    if (holder.context) throw new Error('O contexto da requisição já foi definido e não pode ser trocado.');
    holder.context = freeze(ctx);
  },

  get(): RequestContext | undefined {
    return storage.getStore()?.context;
  },

  require(): RequestContext {
    const ctx = storage.getStore()?.context;
    if (!ctx) throw new MissingRequestContextError();
    return ctx;
  },

  /** Clínica do contexto. Falha se não houver (ex.: cliente tentando usar repositório de clínica). */
  requireCompanyId(): string {
    const { companyId } = this.require();
    if (!companyId) throw new MissingRequestContextError('uma clínica no contexto');
    return companyId;
  },
};
