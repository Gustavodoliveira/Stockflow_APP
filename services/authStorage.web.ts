import type { UserResponse } from "./UserApi";

export const AUTH_STORAGE_KEY = "stockflow.auth.v1";
type Session = { token: string; user: UserResponse };
function read(): Session | null {
  if (typeof window === "undefined") return null;
  let raw: string | null;
  try { raw = window.localStorage.getItem(AUTH_STORAGE_KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as Session;
    if (typeof session.token !== "string" || !session.token || typeof session.user?.id !== "string" || typeof session.user?.name !== "string" || typeof session.user?.role !== "string") throw new Error("Invalid session");
    return session;
  } catch { window.localStorage.removeItem(AUTH_STORAGE_KEY); return null; }
}
export const authStorage = {
  async save(token: string, user: UserResponse): Promise<void> {
    if (typeof window === "undefined") throw new Error("Navegador indisponível.");
    try { window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user })); }
    catch { throw new Error("Não foi possível salvar a sessão. Permita o armazenamento deste site no navegador."); }
  },
  async token(): Promise<string | null> { return read()?.token ?? null; },
  async user(): Promise<UserResponse | null> { return read()?.user ?? null; },
  async clear(): Promise<void> { if (typeof window !== "undefined") { try { window.localStorage.removeItem(AUTH_STORAGE_KEY); } catch { /* A blocked store contains no accessible session. */ } } },
};
