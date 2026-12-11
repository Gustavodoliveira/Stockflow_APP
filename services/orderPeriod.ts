import type { OrderPeriod } from "./Order";

function isoDate(value: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) throw new Error("Use DD/MM/AAAA nas duas datas.");
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number(year) < 1900 || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error("Informe uma data válida.");
  }
  return iso;
}

export function parseOrderPeriod(start: string, end: string): OrderPeriod {
  if (!start.trim() && !end.trim()) return {};
  if (!start.trim() || !end.trim()) throw new Error("Preencha data inicial e final.");
  const startDate = isoDate(start), endDate = isoDate(end);
  if (startDate > endDate) throw new Error("A data inicial deve ser anterior ou igual à final.");
  return { startDate, endDate };
}

// Calendar-day arithmetic, independent of the device time zone.
export function omieOrderPeriod(start: string, end: string, now = new Date()): Required<OrderPeriod> {
  const explicit = parseOrderPeriod(start, end);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const datePart = (key: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === key)?.value ?? "";
  const today = `${datePart("year")}-${datePart("month")}-${datePart("day")}`;
  if (!explicit.startDate || !explicit.endDate) return {
    startDate: new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10),
    endDate: today,
  };
  if (explicit.endDate > today || Date.parse(explicit.endDate) - Date.parse(explicit.startDate) > 30 * 86400000) {
    throw new Error("Use um período passado ou atual de até 31 dias.");
  }
  return { startDate: explicit.startDate, endDate: explicit.endDate };
}
