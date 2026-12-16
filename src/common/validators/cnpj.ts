/**
 * CNPJ numérico (tradicional) e alfanumérico (Receita Federal, IN RFB 2.229/2024, emitido desde julho de 2026).
 *
 * Formato: 12 caracteres alfanuméricos (0-9, A-Z) + 2 dígitos verificadores numéricos.
 * DV: módulo 11 com pesos de 2 a 9, usando o valor de cada caractere = código ASCII - 48
 * ('0'..'9' -> 0..9, 'A'..'Z' -> 17..42). Para CNPJs só numéricos o resultado é o mesmo do cálculo antigo.
 */

const BASE_LENGTH = 12;
const WEIGHTS_DV1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const WEIGHTS_DV2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const SHAPE = /^[0-9A-Z]{12}[0-9]{2}$/;

/** Remove máscara (pontos, barra, hífen, espaços) e converte letras para maiúsculas. */
export function normalizeCnpj(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[.\-/\s]/g, '').toUpperCase();
}

function checkDigit(chars: string, weights: number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    sum += (chars.charCodeAt(i) - 48) * weights[i];
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Calcula os dois dígitos verificadores para uma base de 12 caracteres já normalizada. */
export function computeCnpjCheckDigits(base: string): string {
  const normalized = normalizeCnpj(base);
  if (!/^[0-9A-Z]{12}$/.test(normalized)) throw new Error('A base do CNPJ deve ter 12 caracteres alfanuméricos.');
  const dv1 = checkDigit(normalized, WEIGHTS_DV1);
  const dv2 = checkDigit(`${normalized}${dv1}`, WEIGHTS_DV2);
  return `${dv1}${dv2}`;
}

export function isValidCnpj(value: unknown): boolean {
  const cnpj = normalizeCnpj(value);
  if (!SHAPE.test(cnpj)) return false;
  // Sequências repetidas (00000000000000, 11111111111111…) passam no cálculo, mas não são CNPJs válidos.
  if (/^(.)\1{13}$/.test(cnpj)) return false;
  return computeCnpjCheckDigits(cnpj.slice(0, BASE_LENGTH)) === cnpj.slice(BASE_LENGTH);
}

/** 12ABC34501DE35 -> 12.ABC.345/01DE-35 */
export function formatCnpj(value: string): string {
  const c = normalizeCnpj(value);
  if (c.length !== 14) return value;
  return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
}
