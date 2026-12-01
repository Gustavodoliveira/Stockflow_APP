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
