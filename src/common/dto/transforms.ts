/** Normalizações usadas nos DTOs (class-transformer). Valores não-texto passam intactos para a validação recusar. */
type Input = { value: unknown };

export const trim = ({ value }: Input) => (typeof value === 'string' ? value.trim() : value);

export const trimLower = ({ value }: Input) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

/** Só dígitos; texto vazio vira null (campo opcional apagado). */
export const digitsOnlyOrNull = ({ value }: Input) => {
  if (value === null || value === undefined || typeof value !== 'string') return value;
  const digits = value.replace(/\D/g, '');
  return digits === '' ? null : digits;
};

/** Só dígitos (CPF com ou sem máscara). */
export const digitsOnly = ({ value }: Input) => (typeof value === 'string' ? value.replace(/\D/g, '') : value);

/** Texto de busca: sem espaços nas pontas; vazio = sem filtro. */
export const searchText = ({ value }: Input) => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? undefined : text;
};

/** Escapa % _ e \ para usar o texto do usuário dentro de LIKE. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);
