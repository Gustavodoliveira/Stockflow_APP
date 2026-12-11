export const normalizeRole = (role?: string | null) => role?.trim().toUpperCase().replace(/^ROLE_/, "") ?? "";
export const canSupervise = (role?: string | null) => ["ADMIN", "SUPERVISOR"].includes(normalizeRole(role));
export const canUseProduction = (role?: string | null) => canSupervise(role) || normalizeRole(role) === "PRODUCTION";
export const canUseOrders = (role?: string | null) => canSupervise(role) || normalizeRole(role) === "PICKER";
