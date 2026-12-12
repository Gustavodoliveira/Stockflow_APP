import { api } from "./api";

export interface OperationalReport {
  startDate: string; endDate: string; timeZone: string; generatedAt: string;
  completedProductionOrders: number; separatedOrders: number; separatedOrdersWithShortages: number;
  daily: { date: string; completedProductionOrders: number; separatedOrders: number }[];
  byPicker: { pickerId: string | null; pickerName: string; separatedOrders: number; withShortages: number }[];
  history: {
    historicalProductionOrders: number; historicalSeparatedOrders: number; unattributedSeparatedOrders: number;
    completedProductionsWithoutDate: number; separatedOrdersWithoutDate: number;
  };
}
export function getOperationalReport(startDate: string, endDate: string): Promise<OperationalReport> {
  return api.get("/reports/operations", { params: { startDate, endDate }, timeout: 30000 }).then(r => r.data);
}
export function reportToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const value = (type: string) => parts.find(p => p.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}
export function reportDayOffset(day: string, offset: number): string {
  const date = new Date(`${day}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + offset); return date.toISOString().slice(0, 10);
}

export type LotHistory = {
  itens: {
    pedidoId: string; pedido: string; cliente: string | null; clienteId: number;
    produto: string | null; produtoId: number; lote: string; loteId: number;
    validade: string | null; quantidade: number; registradoEm: string; movimentacaoIappId: number;
  }[];
  proximoOffset: number | null;
};

export async function getLotHistory(lote: string, offset = 0) {
  return (await api.get<LotHistory>("/reports/rastreabilidade", {
    params: { lote, offset, limite: 20 }, timeout: 60000,
  })).data;
}
