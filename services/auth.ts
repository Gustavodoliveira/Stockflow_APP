// Função para decodificar e checar expiração do token JWT
export function isTokenExpired(token: string): boolean {
  try {
    const [, payload] = token.split(".");
    if (!payload) return true;
    const decoded = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (!decoded.exp) return true;
    const now = Math.floor(Date.now() / 1000);
    return decoded.exp < now;
  } catch {
    return true;
  }
}
import { authStorage } from "./authStorage";
import type { UserResponse } from "./UserApi";

export async function saveAuth(token: string, user: UserResponse): Promise<void> { await authStorage.save(token, user); }
export async function getToken(): Promise<string | null> { return authStorage.token(); }
export async function getUser(): Promise<UserResponse | null> { return authStorage.user(); }
export async function clearAuth(): Promise<void> { await authStorage.clear(); }
