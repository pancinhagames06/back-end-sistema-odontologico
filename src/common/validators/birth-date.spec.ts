import { isCalendarDate, isValidBirthDate, todayInClinicTimeZone } from './birth-date';

describe('data de nascimento', () => {
  it('só datas reais no formato YYYY-MM-DD', () => {
    expect(isCalendarDate('2024-02-29')).toBe(true);
    expect(isCalendarDate('2023-02-29')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
    expect(isCalendarDate('01/02/2000')).toBe(false);
    expect(isCalendarDate('2000-1-01')).toBe(false);
  });

  it('entre 1900-01-01 e hoje', () => {
    expect(isValidBirthDate('1900-01-01', '2026-12-18')).toBe(true);
    expect(isValidBirthDate('1899-12-31', '2026-12-18')).toBe(false);
    expect(isValidBirthDate('2026-12-18', '2026-12-18')).toBe(true);
    expect(isValidBirthDate('2026-12-19', '2026-12-18')).toBe(false);
    expect(isValidBirthDate(20001010, '2026-12-18')).toBe(false);
  });

  it('"hoje" é o dia em São Paulo, não em UTC', () => {
    // 18/12 às 01:30 UTC = 17/12 às 22:30 em São Paulo
    expect(todayInClinicTimeZone(new Date('2026-12-18T01:30:00Z'))).toBe('2026-12-17');
    expect(todayInClinicTimeZone(new Date('2026-12-18T03:30:00Z'))).toBe('2026-12-18');
  });
});
