import { api } from "./api";
import type { SincOrder } from "./Order";

export type Checker = { id: string; name: string; role: string };
export type Entry = { lot: string; quantity: string };
export type Scan = { reservationId: string; iappProductId: number; lot: string; quantity: number };

export function conferenceLines(order: SincOrder) {
  return order.itens.flatMap(item => (item.reservas ?? [])
    .filter(reservation => reservation.separatedQuantity > 0)
    .map(reservation => ({ item, reservation })));
}

export function validScan(line: ReturnType<typeof conferenceLines>[number], entry?: Entry): Scan | null {
  const { item, reservation } = line;
  if (!entry || !item.produto || !entry.lot.trim() ||
      entry.lot.trim().toUpperCase() !== reservation.lote.toUpperCase() ||
      !/^\d+$/.test(entry.quantity) || Number(entry.quantity) !== reservation.separatedQuantity) return null;
  return { reservationId: reservation.id, iappProductId: item.produto,
    lot: entry.lot.trim(), quantity: Number(entry.quantity) };
}

export async function getConferenceQueue() {
  return (await api.get<SincOrder[]>("/orders/conferencia")).data;
}
export async function getConferenceOrder(id: string) {
  return (await api.get<SincOrder>(`/orders/${id}/conferencia`)).data;
}
export async function getCheckers() {
  return (await api.get<Checker[]>("/orders/responsaveis")).data.filter(u => u.role === "CONFERENT");
}
export async function assignChecker(id: string, userId: string) {
  return (await api.patch<SincOrder>(`/orders/${id}/conferente`, { userId })).data;
}
export async function confirmAndDispatch(id: string, scans: Scan[], quantidadeVolumes: number, localizacaoEstoque: string) {
  return (await api.post<{ orderId: string; status: string }>(`/orders/${id}/conferencia/confirmar-e-enviar`,
    { scans, quantidadeVolumes, localizacaoEstoque }, { timeout: 300000 })).data;
}

export async function getDispatchStages(id: string) {
  return (await api.get<{action: string; state: string; movementId: number | null}[]>(
    `/orders/${id}/envio-faturamento`
  )).data;
}
