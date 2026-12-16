/** Entidade que pertence a uma clínica. O company_id é SEMPRE definido pelo servidor (contexto da requisição). */
export interface TenantOwned {
  companyId: string;
}
