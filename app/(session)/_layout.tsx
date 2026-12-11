import { AUTH_STORAGE_KEY } from "@/services/authStorage";
import { clearAuth, getToken, isTokenExpired } from "@/services/auth";
import { Slot, useRootNavigationState, useRouter, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

export default function SessionLayout() {
  const router = useRouter();
  const segments = useSegments();
  const inLogin = segments.some(segment => segment === "login");
  const rootKey = useRootNavigationState()?.key;
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    if (!rootKey) return;
    let alive = true;
    let latestCheck = 0;
    async function check() {
      const checkId = ++latestCheck;
      const token = await getToken().catch(() => null);
      if (!alive || latestCheck !== checkId) return;

      const signedIn = Boolean(token && !isTokenExpired(token));
      if (!signedIn && token) await clearAuth().catch(() => {});
      if (!alive || latestCheck !== checkId) return;

      setAuthenticated(signedIn);
      if (!signedIn && !inLogin) router.replace("/login");
      else if (signedIn && inLogin) router.replace("/estoque");
    }

    void check();
    const browser = Platform.OS === "web" && typeof window !== "undefined" ? window : null;
    const changed = (event: StorageEvent) => {
      if (event.key === AUTH_STORAGE_KEY || event.key === null) void check();
    };
    browser?.addEventListener("storage", changed);
    return () => {
      alive = false;
      browser?.removeEventListener("storage", changed);
    };
  }, [inLogin, rootKey, router]);

  // Keep the navigator mounted while switching between authenticated screens.
  return authenticated !== null && authenticated !== inLogin ? <Slot /> : null;
}
