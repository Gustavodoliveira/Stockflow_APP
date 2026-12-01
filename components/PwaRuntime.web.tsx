import { useEffect, useRef, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Alert } from "@/services/feedback";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export default function PwaRuntime() {
  const [offline, setOffline] = useState(false), [install, setInstall] = useState<InstallEvent | null>(null);
  const [update, setUpdate] = useState<ServiceWorker | null>(null), [reloadAvailable, setReloadAvailable] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const refreshRequested = useRef(false), controllerSeen = useRef(false);
  useEffect(() => {
    let active = true; let registration: ServiceWorkerRegistration | undefined;
    const online = () => setOffline(!navigator.onLine);
    const prompt = (event: Event) => { event.preventDefault(); setInstall(event as InstallEvent); };
    const installed = () => { setInstall(null); setIosHelp(false); };
    controllerSeen.current = Boolean(navigator.serviceWorker?.controller);
    const changed = () => {
      if (refreshRequested.current) window.location.reload();
      else if (active && controllerSeen.current) setReloadAvailable(true);
      controllerSeen.current = true;
    };
    online();
    setIosHelp(/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches
      && !(navigator as Navigator & { standalone?: boolean }).standalone);
    window.addEventListener("online", online); window.addEventListener("offline", online);
    window.addEventListener("beforeinstallprompt", prompt); window.addEventListener("appinstalled", installed);
    const check = () => { if (registration && navigator.onLine) void registration.update().catch(() => undefined); };
    const visible = () => { if (document.visibilityState === "visible") check(); };
    const found = () => {
      const worker = registration?.installing;
      if (!worker) return;
      worker.addEventListener("statechange", () => { if (active && worker.state === "installed" && navigator.serviceWorker.controller) setUpdate(registration?.waiting ?? worker); });
    };
    if (!__DEV__ && "serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.addEventListener("controllerchange", changed);
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(value => {
        if (!active) return;
        registration = value; if (value.waiting) setUpdate(value.waiting);
        value.addEventListener("updatefound", found); found();
      }).catch(() => { /* Online operation remains available if offline installation is blocked. */ });
    }
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      window.removeEventListener("online", online); window.removeEventListener("offline", online);
      window.removeEventListener("beforeinstallprompt", prompt); window.removeEventListener("appinstalled", installed);
      navigator.serviceWorker?.removeEventListener("controllerchange", changed);
      registration?.removeEventListener("updatefound", found); document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  async function installApp() {
    const event = install; if (!event) return;
    setInstall(null);
    try { await event.prompt(); await event.userChoice; } catch { /* The browser keeps its own install menu. */ }
  }
  function refresh() {
    Alert.alert("Atualizar Stockflow", "Salve o que estiver preenchendo antes de atualizar esta janela.", [
      { text: "Voltar", style: "cancel" }, { text: "Atualizar agora", onPress: () => {
        if (reloadAvailable) window.location.reload();
        else if (update?.state === "installed") { refreshRequested.current = true; update.postMessage({ type: "ACTIVATE_UPDATE" }); }
        else window.location.reload();
      } },
    ]);
  }
  return <View style={{ backgroundColor: "#101c3a", flexShrink: 0 }}>
    {offline && <Text accessibilityLiveRegion="polite" style={{ color: "#ffcd91", padding: 12, textAlign: "center" }}>Sem conexão. Consultas, salvamentos e movimentações exigem acesso à API.</Text>}
    {(update || reloadAvailable) && <TouchableOpacity accessibilityRole="button" onPress={refresh} style={{ padding: 12 }}><Text style={{ color: "#a6d4ff", textAlign: "center" }}>Nova versão disponível · Atualizar Stockflow</Text></TouchableOpacity>}
    {install && <TouchableOpacity accessibilityRole="button" onPress={installApp} style={{ padding: 12 }}><Text style={{ color: "#a6d4ff", textAlign: "center", fontWeight: "700" }}>Instalar Stockflow neste dispositivo</Text></TouchableOpacity>}
    {iosHelp && !install && <TouchableOpacity accessibilityRole="button" onPress={() => setIosHelp(false)} style={{ padding: 10 }}><Text style={{ color: "#9bb5d6", textAlign: "center", fontSize: 12 }}>No Safari: Compartilhar → Adicionar à Tela de Início. Toque para ocultar.</Text></TouchableOpacity>}
  </View>;
}
