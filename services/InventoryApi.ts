import { api } from "./api";

export type InventoryState = "COUNTED" | "READY" | "SENDING" | "REGISTERED" | "REJECTED" | "UNCERTAIN";
export interface CountRequest {
  clientRequestId: string; productId: number; lot: string; warehouseId: number; countedQuantity: number;
  location?: string | null; lotDescription?: string | null; fabricationDate?: string | null; expiryDate?: string | null;
  invoice?: string | null; observations?: string | null; unitCost?: number | null;
}
export interface InventoryCount extends Omit<CountRequest, "clientRequestId"> {
  id: string; productName: string; unit: string; warehouseName: string; systemQuantity: number; difference: number;
  externalLotId: number | null; newLot: boolean; createdBy: string; createdByName: string; createdAt: string;
  registeredBy: string | null; registeredByName: string | null; submittedAt: string | null; registeredAt: string | null;
  state: InventoryState; reconciledByName: string | null; reconciledAt: string | null; reconciliationEvidence: string | null;
}
export interface LotLookup { found: boolean; lot: null | {
  id: number; productId: number; warehouseId: number; code: string; balance: number;
  location: string | null; fabricationDate: string | null; expiryDate: string | null;
}; }
export interface CountHistory { content: InventoryCount[]; page: number; totalPages: number; totalElements: number; }
export const lookupInventoryLot = (productId: number, lot: string, warehouseId: number): Promise<LotLookup> =>
  api.get("/inventory/lot", { params: { productId, lot, warehouseId }, timeout: 60000 }).then(r => r.data);
export const saveInventoryCount = (body: CountRequest): Promise<InventoryCount> =>
  api.post("/inventory/counts", body, { timeout: 60000 }).then(r => r.data);
export const getInventoryCounts = (page = 0): Promise<CountHistory> =>
  api.get("/inventory/counts", { params: { page }, timeout: 30000 }).then(r => r.data);
export const getInventoryCount = (id: string): Promise<InventoryCount> =>
  api.get(`/inventory/counts/${id}`, { timeout: 30000 }).then(r => r.data);
export const registerInventoryLot = (id: string): Promise<InventoryCount> =>
  api.post(`/inventory/counts/${id}/register`, {}, { timeout: 60000 }).then(r => r.data);
export const reconcileInventoryLot = (id: string, applied: boolean, externalLotId: number | null, evidence: string): Promise<InventoryCount> =>
  api.post(`/inventory/counts/${id}/reconcile`, { applied, externalLotId, evidence }, { timeout: 60000 }).then(r => r.data);
