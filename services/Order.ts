import { api } from "./api";



export interface SincOrder {
  id: string; // UUID
  externalId: number;
  orderSource?: "IAPP" | "OMIE";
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
  valorTotal?: string; // legado
  createdAt: string; // Instant como string ISO
  updatedAt?: string; // Instant como string ISO
  conferenceAssigneeId?: string;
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
  produto: number;
  qtde: number;
  valorUnitario?: string; // legado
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
export type SyncResult = { processed: number; created: number; updated: number };

export function sincOrder(period: OrderPeriod = {}): Promise<SyncResult> {
  return api.post("/orders/sync", null, { params: period, timeout: 300000 })
    .then(res => res.data as SyncResult);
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
export function orderStatusLabel(status?: string): string {
  const labels: Record<string, string> = {
    aguardando_separador: "Aguardando separador", separacao: "Em separação",
    separado_com_pendencias: "Separado com pendências", aguardando_conferencia: "Separação concluída", separado: "Separação concluída", cancelado: "Cancelado no Stockflow", faturado: "Faturado",
    conferido: "Conferido", envio_faturamento: "Envio para faturamento", pronto_faturar: "Pronto para faturar no Omie",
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


export type ConferenceScan = { reservationId: string; iappProductId: number; lot: string; quantity: number };
export type ConferenceVolumes = { quantidadeVolumes: number; localizacaoEstoque: string };
export type ConferenceConfirmation = ConferenceVolumes & ({ scans: ConferenceScan[] } | { manualReason: string });
export type ConferenceDispatchStep = { sequence: number; action: string; state: string; lotId?: number; quantity?: number; movementId?: number; reason?: string };
export async function confirmOrderConference(id: string, request: ConferenceConfirmation): Promise<void> {
  await api.post(`/orders/${id}/conferencia/confirmar`, request, { timeout: 60000 });
}
export function getOrderDispatch(id: string): Promise<ConferenceDispatchStep[]> {
  return api.get(`/orders/${id}/envio-faturamento`).then(res => res.data as ConferenceDispatchStep[]);
}
export function dispatchOrder(id: string): Promise<{ status: string }> {
  return api.post(`/orders/${id}/envio-faturamento`, null, { timeout: 180000 }).then(res => res.data as { status: string });
}

export interface OmieImportResult { prontos: number; novos: number; atualizados: number; ignorados: number; pendencias?: Record<string, string> }
export function importOmieOrders(period: Required<OrderPeriod>): Promise<OmieImportResult> {
  return api.post("/orders/sync/omie", null, { params: { ...period, preview: false }, timeout: 180000 })
    .then(response => response.data as OmieImportResult);
}


export function listConferenceQueue(): Promise<SincOrder[]> {
  return api.get<SincOrder[]>("/orders/conferencia").then(({data}) => data);
}

export function getConferenceQueueOrder(id: string): Promise<SincOrder> {
  return api.get<SincOrder>(`/orders/${id}/conferencia`).then(({data}) => data);
}

export type OrderAssignee = { id: string; name: string; role: "PICKER" | "CONFERENT" };
export function getOrderAssignees(): Promise<OrderAssignee[]> {
  return api.get("/orders/responsaveis").then(r => r.data);
}
export function assignConference(id: string, userId: string): Promise<SincOrder> {
  return api.patch(`/orders/${id}/conferente`, { userId }).then(r => r.data);
}
