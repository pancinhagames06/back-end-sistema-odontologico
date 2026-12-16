import { computeCnpjCheckDigits, formatCnpj, isValidCnpj, normalizeCnpj } from './cnpj';

describe('CNPJ', () => {
  describe('isValidCnpj', () => {
    it.each([
      ['00.000.000/0001-91', 'numérico com máscara'],
      ['00000000000191', 'numérico sem máscara'],
      ['11.222.333/0001-81', 'numérico de exemplo'],
      ['12.ABC.345/01DE-35', 'alfanumérico com máscara (exemplo oficial)'],
      ['12ABC34501DE35', 'alfanumérico sem máscara'],
      ['12abc34501de35', 'alfanumérico em minúsculas'],
      ['AB12C34D0001-84', 'alfanumérico com máscara parcial'],
    ])('aceita %s (%s)', (cnpj) => {
      expect(isValidCnpj(cnpj)).toBe(true);
    });

    it.each([
      ['00.000.000/0001-92', 'dígito verificador errado'],
      ['12.ABC.345/01DE-36', 'DV alfanumérico errado'],
      ['12.ABC.345/01DE-3A', 'DV com letra'],
      ['0000000000019', 'curto demais'],
      ['000000000001910', 'longo demais'],
      ['11111111111111', 'sequência repetida'],
      ['00000000000000', 'zeros'],
      ['12.ABC.345/01D@-35', 'caractere inválido'],
      ['', 'vazio'],
    ])('recusa %s (%s)', (cnpj) => {
      expect(isValidCnpj(cnpj)).toBe(false);
    });

    it('recusa valores que não são texto', () => {
      expect(isValidCnpj(191)).toBe(false);
      expect(isValidCnpj(null)).toBe(false);
      expect(isValidCnpj(undefined)).toBe(false);
    });
  });

  it('calcula os dígitos verificadores', () => {
    expect(computeCnpjCheckDigits('000000000001')).toBe('91');
    expect(computeCnpjCheckDigits('12ABC34501DE')).toBe('35');
  });

  it('normaliza e formata', () => {
    expect(normalizeCnpj(' 12.abc.345/01de-35 ')).toBe('12ABC34501DE35');
    expect(formatCnpj('12ABC34501DE35')).toBe('12.ABC.345/01DE-35');
    expect(formatCnpj('00000000000191')).toBe('00.000.000/0001-91');
  });
});
