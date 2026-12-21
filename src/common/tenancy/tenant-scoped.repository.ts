import type {
  DataSource,
  DeepPartial,
  EntityManager,
  EntityTarget,
  FindManyOptions,
  FindOneOptions,
  FindOptionsWhere,
  Repository,
} from 'typeorm';
import { RequestContextStore, TenantViolationError } from './request-context';
import type { TenantOwned } from './tenant-owned';

type Where<T> = FindOptionsWhere<T> | FindOptionsWhere<T>[];

/**
 * Base dos repositórios de dados de clínica. TODA operação passa pelo company_id do contexto:
 * - leituras: o filtro company_id é acrescentado em cada condição (inclusive em listas de condições "OU");
 * - criação: company_id é preenchido pelo contexto;
 * - gravação/atualização: recusa entidade ou filtro de outra clínica, e recusa mudar company_id.
 * Sem contexto, nada roda (MissingRequestContextError). Registro de outra clínica simplesmente "não existe".
 */
export abstract class TenantScopedRepository<T extends TenantOwned> {
  private manager: EntityManager;

  protected constructor(
    dataSource: DataSource,
    private readonly entity: EntityTarget<T>,
  ) {
    this.manager = dataSource.manager;
  }

  /** Mesmo repositório, operando dentro de uma transação. */
  withManager(manager: EntityManager): this {
    const clone = Object.create(Object.getPrototypeOf(this) as object) as this;
    Object.assign(clone, this, { manager });
    return clone;
  }

  protected get repository(): Repository<T> {
    return this.manager.getRepository(this.entity);
  }

  protected get companyId(): string {
    return RequestContextStore.requireCompanyId();
  }

  /** Acrescenta o company_id do contexto a cada condição; recusa company_id diferente. */
  protected scoped(where?: Where<T>): Where<T> {
    const companyId = this.companyId;
    const apply = (condition: FindOptionsWhere<T>): FindOptionsWhere<T> => {
      const given = (condition as { companyId?: unknown }).companyId;
      if (given !== undefined && given !== companyId) throw new TenantViolationError();
      return { ...condition, companyId };
    };
    if (Array.isArray(where)) {
      if (where.length === 0) return [{ companyId } as FindOptionsWhere<T>];
      return where.map(apply);
    }
    return apply(where ?? {});
  }

  // Métodos async: qualquer recusa (sem contexto, outra clínica) chega como promise rejeitada.
  async find(options: FindManyOptions<T> = {}): Promise<T[]> {
    return this.repository.find({ ...options, where: this.scoped(options.where) });
  }

  async findOne(where: Where<T>, options: Omit<FindOneOptions<T>, 'where'> = {}): Promise<T | null> {
    return this.repository.findOne({ ...options, where: this.scoped(where) });
  }

  async findAndCount(options: FindManyOptions<T> = {}): Promise<[T[], number]> {
    return this.repository.findAndCount({ ...options, where: this.scoped(options.where) });
  }

  async count(where?: Where<T>): Promise<number> {
    return this.repository.count({ where: this.scoped(where) });
  }

  async exists(where: Where<T>): Promise<boolean> {
    return this.repository.exists({ where: this.scoped(where) });
  }

  /** Cria a entidade já com o company_id do contexto. company_id diferente no dado é recusado. */
  create(data: DeepPartial<T>): T {
    const companyId = this.companyId;
    const given = (data as { companyId?: unknown }).companyId;
    if (given !== undefined && given !== companyId) throw new TenantViolationError();
    return this.repository.create({ ...data, companyId } as DeepPartial<T>);
  }

  /**
   * Grava uma entidade da clínica do contexto (nova ou carregada por este repositório).
   * O save do TypeORM atualiza pela chave primária: por isso, se já existe um registro com essa chave,
   * confere no banco que ele é da mesma clínica antes de gravar (impede sobrescrever registro de outra
   * clínica montando uma entidade com o id dela).
   */
  async save(entity: T): Promise<T> {
    const companyId = this.companyId;
    if (!entity.companyId) entity.companyId = companyId;
    if (entity.companyId !== companyId) throw new TenantViolationError();

    const repository = this.repository;
    const primaryKey = repository.metadata.getEntityIdMap(entity);
    if (primaryKey) {
      const existing = (await repository.findOne({
        where: primaryKey as FindOptionsWhere<T>,
        select: { companyId: true } as FindOneOptions<T>['select'],
      })) as TenantOwned | null;
      if (existing && existing.companyId !== companyId) throw new TenantViolationError();
    }
    return repository.save(entity);
  }

  /**
   * Atualiza campos de registros da clínica do contexto que casem com o filtro.
   * Devolve quantos foram afetados (0 = não existe ou é de outra clínica).
   */
  async update(where: FindOptionsWhere<T>, patch: DeepPartial<T>): Promise<number> {
    if ((patch as { companyId?: unknown }).companyId !== undefined) {
      throw new TenantViolationError('company_id não pode ser alterado.');
    }
    const result = await this.repository.update(
      this.scoped(where),
      patch as Parameters<Repository<T>['update']>[1],
    );
    return result.affected ?? 0;
  }
}

/** Repositório de entidade com chave "id". */
export abstract class TenantScopedIdRepository<T extends TenantOwned & { id: string }> extends TenantScopedRepository<T> {
  async findById(id: string, options: Omit<FindOneOptions<T>, 'where'> = {}): Promise<T | null> {
    return this.findOne({ id } as FindOptionsWhere<T>, options);
  }

  async updateById(id: string, patch: DeepPartial<T>): Promise<number> {
    return this.update({ id } as FindOptionsWhere<T>, patch);
  }

  /**
   * Exclusão real, só na clínica do contexto. Use apenas onde a regra permite remover (ex.: contrato padrão, R18);
   * prontuário (pacientes, anamneses, relatórios, procedimentos) nunca é excluído (ADR-0006).
   */
  async deleteById(id: string): Promise<number> {
    const result = await this.repository.delete(this.scoped({ id } as FindOptionsWhere<T>));
    return result.affected ?? 0;
  }
}
