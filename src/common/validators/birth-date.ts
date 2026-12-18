import { registerDecorator, type ValidationOptions } from 'class-validator';

/** Fuso das clínicas: "hoje" para datas de calendário (a API e o banco trabalham em UTC). */
export const CLINIC_TIME_ZONE = 'America/Sao_Paulo';

/** Data de hoje (YYYY-MM-DD) no fuso das clínicas. */
export function todayInClinicTimeZone(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(now);
}

/** YYYY-MM-DD que existe no calendário (recusa 2026-02-30). */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Data de nascimento (R5): data real, não futura, não anterior a 1900. */
export function isValidBirthDate(value: unknown, today = todayInClinicTimeZone()): boolean {
  return typeof value === 'string' && isCalendarDate(value) && value >= '1900-01-01' && value <= today;
}

export function IsBirthDate(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'isBirthDate',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: 'Informe uma data de nascimento válida.', ...options },
      validator: { validate: (value: unknown) => isValidBirthDate(value) },
    });
}
