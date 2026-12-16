/** Formato único de erro da API (ver docs/api-conventions.md). */
export interface ApiErrorBody {
  statusCode: number;
  /** Código estável, para o front decidir o que fazer sem depender do texto. */
  code: string;
  /** Mensagem em português, pronta para exibir. */
  message: string;
  /** Erros por campo (caminho com ponto, ex.: "company.cnpj"). */
  fields?: Record<string, string>;
  path: string;
  timestamp: string;
}
