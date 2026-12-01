import * as SecureStore from "expo-secure-store";
import type { UserResponse } from "./UserApi";

export const AUTH_STORAGE_KEY = "stockflow.auth.v1";
export const authStorage = {
  async save(token: string, user: UserResponse): Promise<void> {
    try {
      await SecureStore.setItemAsync("user", JSON.stringify(user));
      await SecureStore.setItemAsync("token", token);
    } catch (error) { await this.clear(); throw error; }
  },
  async token(): Promise<string | null> { return SecureStore.getItemAsync("token"); },
  async user(): Promise<UserResponse | null> {
    const raw = await SecureStore.getItemAsync("user");
    if (!raw) return null;
    try { return JSON.parse(raw) as UserResponse; } catch { await this.clear(); return null; }
  },
  async clear(): Promise<void> {
    await Promise.all([SecureStore.deleteItemAsync("token"), SecureStore.deleteItemAsync("user")]);
  },
};
