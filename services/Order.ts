import { api } from "./api";



export interface SincOrder {
  orderSource?: "OMIE" | "IAPP";
  conferenceAssigneeId?: string | null;
  id: string; // UUID
  externalId: number;
  numeroPedido: string;
  cliente: number;
  status: string;
  xped?: string;
  especieVolumes?: string;
  qtdeVolumes?: string;
  dataPrevisao?: string;
  dataCriacao?: string;
  dataUltimaAtualizacao?: string;
  valorFrete?: string; // BigDecimal como string
  valorTotal: string; // BigDecimal como string
  createdAt: string; // Instant como string ISO
  updatedAt?: string; // Instant como string ISO
  userId?: string; // UUID
  statusInterno?: string;
  localizacao?: string;
  nomeCliente?: string;
  itens: ExternalOrderItem[];
  billedAt?: string; billedByName?: string;
  cancelledAt?: string; cancelledByName?: string; cancellationReason?: string;
}

export interface LotReservation {
  id: string;
  externalLotId: number | null;
  lote: string;
  quantity: number;
  separatedQuantity: number;
  scannedLot?: string;
  scannedAt?: string;
  scannedBy?: string;
  scannedQuantity?: number;
  dataValidade?: string;
  localizacao?: string;
}

export interface ExternalOrderItem {
  reservas?: LotReservation[];
  reservedQuantity: number;
  separatedQuantity: number;
  missingQuantity: number;
  separationNote?: string;
  id: string; // UUID
  externalOrder?: any; // Referência ao pedido externo, pode ser omitido ou tipado melhor se necessário
  externalItemId: number;
  produto: number | null;
  omieProductId?: number | null;
  qtde: number;
  valorUnitario: string; // BigDecimal como string
  dadosAdicionais?: string;
  obsItem?: string;
  pesoBruto?: number;
  pesoLiquido?: number;
  unidade?: string;
  lote?: string;
  dataValidade?: string;
  localizacao?: string;
  nomeProduto?: string;
  tipoProduto?: string;
}



export type OrderPeriod = { startDate?: string; endDate?: string };
export type OmieOrder = {
  id: string;
  numero: string;
  cliente: string;
  previsao: string;
  itens: { codigo: string; descricao: string; quantidade: string; unidade: string }[];
};

export type OmieSync = {
  novos: number;
  atualizados: number;
  pendencias: { pedido: OmieOrder; motivo: string }[];
};

export async function syncOmieOrders(signal?: AbortSignal) {
  const response = await api.post<OmieSync>("/orders/sync/omie/separacao", null, {
    timeout: 300000,
    signal,
  });
  return response.data;
}

export function getOrders(period: OrderPeriod = {}): Promise<SincOrder[]> {
  return api.get("/orders", { params: period }).then(res => res.data as SincOrder[]);
}

export function setUserInOrder(orderId: string, userId: string): Promise<SincOrder> {
  console.log(`Associando usuário ${userId} ao pedido ${orderId}`);
  return api.patch(`/orders/${orderId}/separador`, { userId }, { timeout: 120000 }).then(res => res.data as SincOrder);
}

export function getRawOrder(orderId: string): Promise<SincOrder> {
  return api.get(`/orders/${orderId}`).then((res) => res.data as SincOrder);
}

export function removeUserFromOrder(orderId: string): Promise<void> {
  return api.delete(`/orders/${orderId}/separador`).then(() => {});
}

export type SeparationRequest = {
  submitForCheck: boolean;
  items: { itemId: string; note: string; reservations: { reservationId: string; separatedQuantity: number }[] }[];
};
export function saveOrderSeparation(id: string, request: SeparationRequest): Promise<SincOrder> {
  return api.patch(`/orders/${id}/separacao`, request).then(res => res.data as SincOrder);
}
export function getSeparatedOrders(): Promise<SincOrder[]> {
  return api.get("/orders/separados").then(res => res.data as SincOrder[]);
}
export function inConference(order: SincOrder) {
  return order.orderSource === "OMIE" &&
    ["separado", "conferido", "envio_faturamento", "pronto_faturar"].includes(order.statusInterno ?? "");
}

export function orderStatusLabel(status?: string): string {
  const labels: Record<string, string> = {
    conferido: "Conferido", envio_faturamento: "Envio ao faturamento em andamento", pronto_faturar: "Pronto para faturar no Omie",
    aguardando_vinculo: "Produto sem correspondência no iApp",
    aguardando_separador: "Aguardando separador", separacao: "Em separação",
    separado_com_pendencias: "Separado com pendências", aguardando_conferencia: "Separação concluída", separado: "Separação concluída", cancelado: "Cancelado no Stockflow", faturado: "Faturado",
    completo: "Completo", incompleto: "Incompleto",
  };
  return status ? labels[status] ?? status : "Aguardando separador";
}

export type LotScanResult = {
  id: string; reservationId: string; expectedLot: string; scannedLot: string;
  quantity: number; scannedAt: string; actorName: string;
};
export function scanOrderLot(orderId: string, reservationId: string, lot: string, quantity: number): Promise<LotScanResult> {
  return api.post(`/orders/${orderId}/bipagens`, { reservationId, lot, quantity }).then(res => res.data as LotScanResult);
}
export async function downloadOrderReceipt(orderId: string): Promise<void> {
  const { getToken } = await import("./auth");
  const { Platform } = await import("react-native");
  const token = await getToken();
  if (!token) throw new Error("Entre novamente para baixar o cupom.");
  const path = `/orders/${orderId}/cupom`, name = `cupom-80mm-${orderId}.pdf`;
  if (Platform.OS === "web") {
    const response = await api.get(path, { responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a"); link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); return;
  }
  const FileSystem = await import("expo-file-system/legacy");
  const Sharing = await import("expo-sharing");
  const result = await FileSystem.downloadAsync(`${api.defaults.baseURL?.replace(/\/$/, "")}${path}`,
    `${FileSystem.cacheDirectory}${name}`, { headers: { Authorization: `Bearer ${token}` } });
  if (result.status !== 200) throw new Error("Não foi possível baixar o cupom.");
  if (!await Sharing.isAvailableAsync()) throw new Error("Compartilhamento indisponível neste dispositivo.");
  await Sharing.shareAsync(result.uri, { mimeType: "application/pdf", dialogTitle: "Cupom de separação 80 mm", UTI: "com.adobe.pdf" });
}

export function refreshOrderProductLots(orderId: string, itemId: string): Promise<SincOrder> {
  return api.post(`/orders/${orderId}/itens/${itemId}/buscar-lotes`, null, { timeout: 120000 }).then(res => res.data as SincOrder);
}
export function cancelOrder(orderId: string, reason: string): Promise<SincOrder> {
  return api.post(`/orders/${orderId}/cancelar`, { reason }).then(res => res.data as SincOrder);
}

export function markOrderBilled(orderId: string): Promise<SincOrder> {
  return api.post(`/orders/${orderId}/faturado`).then(res => res.data as SincOrder);
}

export async function dispatchOmieOrder(id: string) {
  const response = await api.post<{ orderId: string; status: string }>(
    `/orders/${id}/envio-faturamento`, null, { timeout: 300000 },
  );
  return response.data;
}
