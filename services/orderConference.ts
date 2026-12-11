import type { ConferenceScan, ConferenceVolumes, SincOrder } from "./Order";

import { canSupervise } from "./operationalRoles";

type Actor = { id: string; role: string };
export const isConferent = (role?:string|null) => role?.trim().toUpperCase().replace(/^ROLE_/,"") === "CONFERENT";
export function canOpenOrderConference(order: SincOrder, actor?: Actor | null): boolean {
  return order.orderSource === "OMIE" && Boolean(actor && order.userId && actor.id !== order.userId &&
    (canSupervise(actor.role) || (isConferent(actor.role) && order.conferenceAssigneeId === actor.id)) &&
    ["separado", "conferido", "envio_faturamento", "pronto_faturar"].includes(order.statusInterno ?? ""));
}

export function conferenceTargets(order: SincOrder) {
  return order.itens.flatMap(item => (item.reservas ?? [])
    .filter(lot => lot.separatedQuantity > 0)
    .map(lot => ({ reservationId: lot.id, iappProductId: item.produto,
      name: item.nomeProduto ?? `Produto ${item.produto}`, unit: item.unidade, lot: lot.lote,
      quantity: lot.separatedQuantity, expiry: lot.dataValidade })));
}
export function conferenceVolumes(volumeCount: string, stockLocation: string): ConferenceVolumes {
  const rawCount = volumeCount.trim();
  const quantidadeVolumes = Number(rawCount);
  if (!/^\d{1,9}$/.test(rawCount) || quantidadeVolumes <= 0) {
    throw new Error("Informe uma quantidade inteira de volumes entre 1 e 999.999.999.");
  }
  const localizacaoEstoque = stockLocation.trim();
  if (!localizacaoEstoque || localizacaoEstoque.length > 60 || /[\u0000-\u001f\u007f]/.test(localizacaoEstoque)) {
    throw new Error("Informe a localização no estoque, com até 60 caracteres.");
  }
  return { quantidadeVolumes, localizacaoEstoque };
}

export type ConferenceInput = { lot: string; quantity: string; productConfirmed: boolean };
export function conferenceScan(target: ReturnType<typeof conferenceTargets>[number], input?: ConferenceInput): ConferenceScan {
  if (!input?.productConfirmed) throw new Error("Confirme o produto desta linha.");
  if (input.lot.trim().toUpperCase() !== target.lot.trim().toUpperCase()) throw new Error("O código não corresponde ao lote separado.");
  const quantity = Number(input.quantity);
  if (!/^\d+$/.test(input.quantity) || !Number.isSafeInteger(quantity) || quantity !== target.quantity)
    throw new Error("A quantidade não corresponde à separação.");
  return { reservationId: target.reservationId, iappProductId: target.iappProductId, lot: input.lot.trim(), quantity };
}
