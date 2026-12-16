/**
 * Evaluación de la franja horaria permitida (función pura, sin reloj ni framework).
 * Autor: Ing. Heri Espinosa
 *
 * Proceso:
 * 1. Convierte el instante a día de la semana y hora local de la zona IANA configurada.
 * 2. Comprueba que ese día esté en la lista de días permitidos.
 * 3. Comprueba la hora: si `start < end`, la franja es `[start, end)`; si `start > end`, cruza la
 *    medianoche y vale `[start, 24:00) ∪ [00:00, end)`. El día que cuenta es el día local actual.
 */

import type { AccessHours, Weekday } from '@tapkeypass/shared-types';

const WEEKDAY_BY_SHORT_NAME: Readonly<Record<string, Weekday>> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun',
};

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

interface LocalTime {
  readonly weekday: Weekday;
  readonly minutes: number;
}

export function localTimeIn(nowMs: number, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs));
  const value = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? '';
  const weekday = WEEKDAY_BY_SHORT_NAME[value('weekday')];
  if (!weekday) {
    throw new Error('No se pudo calcular el día local de la política horaria.');
  }
  return { weekday, minutes: Number(value('hour')) * 60 + Number(value('minute')) };
}

export function isWithinAccessHours(nowMs: number, hours: AccessHours): boolean {
  const local = localTimeIn(nowMs, hours.timeZone);
  if (!hours.days.includes(local.weekday)) {
    return false;
  }
  const start = minutesOf(hours.start);
  const end = minutesOf(hours.end);
  return start < end ? local.minutes >= start && local.minutes < end : local.minutes >= start || local.minutes < end;
}
