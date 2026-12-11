import { canSupervise } from "@/services/operationalRoles";
import { assignConference, getOrderAssignees, type OrderAssignee } from "@/services/Order";
import { Alert } from "@/services/feedback";
import { getUser } from "@/services/auth";
import { confirmOrderConference, dispatchOrder, getOrderDispatch, getRawOrder, getConferenceQueueOrder, orderStatusLabel } from "@/services/Order";
import type { ConferenceDispatchStep, SincOrder } from "@/services/Order";
import { canOpenOrderConference, conferenceScan, conferenceTargets, conferenceVolumes, isConferent } from "@/services/orderConference";
import type { ConferenceInput } from "@/services/orderConference";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const empty: ConferenceInput = { productConfirmed: false, lot: "", quantity: "" };
function errorText(error: unknown, fallback: string) {
  const value = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof value === "string" && value.trim() ? value : fallback;
}
const actionNames: Record<string, string> = { TRACE: "Rastreabilidade Omie", DEBIT: "Baixa iApp", RELEASE: "Liberar no Omie" };
const stateNames: Record<string, string> = { PENDING: "Pendente", SENDING: "Em envio", UNCERTAIN: "A conciliar", CONFIRMED: "Confirmado" };

export default function ConferenceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [supervisor, setSupervisor] = useState(false);
  const [assignees, setAssignees] = useState<OrderAssignee[] | null>(null);
  const [conferenceOnly, setConferenceOnly] = useState(false);
  const [order, setOrder] = useState<SincOrder | null>(null);
  const [inputs, setInputs] = useState<Record<string, ConferenceInput>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [manual, setManual] = useState(false);
  const [reason, setReason] = useState("");
  const [volumeCount, setVolumeCount] = useState("");
  const [stockLocation, setStockLocation] = useState("");
  const [volumeError, setVolumeError] = useState("");
  const [stepList, setStepList] = useState<ConferenceDispatchStep[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const lock = useRef(false);
  const newestLoad = useRef(0);

  const reload = useCallback(async () => {
    if (!id) throw new Error("Pedido não informado.");
    const loadNo = ++newestLoad.current;
    const actor = await getUser();
    const dedicated = isConferent(actor?.role);
    setConferenceOnly(dedicated);
    setSupervisor(canSupervise(actor?.role));
    const current = await (dedicated ? getConferenceQueueOrder(id) : getRawOrder(id));
    if (loadNo !== newestLoad.current) return;
    if (current.id !== id || !canOpenOrderConference(current, actor)) {
      setOrder(null);
      throw new Error("Conferência indisponível para este pedido ou usuário.");
    }
    setOrder(current);
    if (current.statusInterno === "separado") setStepList(null);
    else await getOrderDispatch(id).then(steps => { if (loadNo === newestLoad.current) setStepList(steps); })
      .catch(() => { if (loadNo === newestLoad.current) setStepList(null); });
  }, [id]);

  useEffect(() => {
    setLoading(true); setOrder(null); setAssignees(null); setInputs({}); setRowErrors({}); setStepList(null); setManual(false); setReason(""); setVolumeCount(""); setStockLocation(""); setVolumeError(""); setNote("");
    let current = true;
    reload().catch(e => { if (current) setNote(e instanceof Error && !("response" in e) ? e.message : "Não foi possível carregar a conferência."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; newestLoad.current++; };
  }, [reload]);

  async function chooseConferent() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setNote("");
    try { setAssignees((await getOrderAssignees()).filter(u => u.role === "CONFERENT" && u.id !== order?.userId)); }
    catch (e) { setNote(errorText(e, "Não foi possível carregar os conferentes.")); }
    finally { lock.current = false; setBusy(false); }
  }

  async function saveAssignee(user: OrderAssignee) {
    if (!id || !supervisor || order?.statusInterno !== "separado" || lock.current) return;
    lock.current = true; setBusy(true); setNote("");
    try {
      setOrder(await assignConference(id, user.id)); setAssignees(null);
      setNote(`Pedido atribuído a ${user.name}.`);
    } catch (e) { setNote(errorText(e, "Não foi possível atribuir o pedido.")); }
    finally { lock.current = false; setBusy(false); }
  }

  function edit(key: string, patch: Partial<ConferenceInput>) {
    setInputs(prev => ({ ...prev, [key]: { ...(prev[key] ?? empty), ...patch } }));
    setRowErrors(prev => ({ ...prev, [key]: "" }));
  }

  async function save() {
    if (!id || !order || order.id !== id || order.statusInterno !== "separado" || lock.current) return;
    let volumes: ReturnType<typeof conferenceVolumes>;
    try {
      volumes = conferenceVolumes(volumeCount, stockLocation);
      setVolumeError("");
    } catch (error) {
      setVolumeError((error as Error).message);
      return;
    }
    let request: Parameters<typeof confirmOrderConference>[1];
    if (manual) {
      if (!reason.trim()) { setNote("Informe o motivo da conferência manual."); return; }
      request = { ...volumes, manualReason: reason.trim() };
    } else {
      const targets = conferenceTargets(order);
      if (!targets.length) { setNote("Este pedido não tem lotes separados pra conferir."); return; }
      const errors: Record<string, string> = {};
      const scans = targets.flatMap(target => {
        try { return [conferenceScan(target, inputs[target.reservationId])]; }
        catch (e) { errors[target.reservationId] = (e as Error).message; return []; }
      });
      setRowErrors(errors);
      if (scans.length !== targets.length) {
        setNote("Confira produto, lote e quantidade em todas as linhas antes de salvar.");
        return;
      }
      request = { ...volumes, scans };
    }
    lock.current = true; setBusy(true); setNote("");
    try {
      await confirmOrderConference(id, request);
      setOrder(current => current ? { ...current, statusInterno: "conferido" } : null);
      setNote("Conferência registrada. Nenhum lote foi baixado.");
      await reload().catch(() => {});
    } catch (e) {
      setNote(errorText(e, "Não foi possível confirmar o registro. Atualize antes de tentar novamente."));
      await reload().catch(() => {});
    } finally { lock.current = false; setBusy(false); }
  }

  async function refresh() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setNote("");
    try { await reload(); }
    catch { setNote("Não foi possível atualizar o pedido."); }
    finally { lock.current = false; setBusy(false); }
  }

  function askDispatch() {
    if (!id || lock.current || !order || order.id !== id || !["conferido", "envio_faturamento"].includes(order.statusInterno ?? "")) return;
    Alert.alert("Enviar para faturar?", "Esta ação pode movimentar o estoque real no iApp e liberar o pedido no Omie. Ela não emite a NF-e.", [
      { text: "Voltar", style: "cancel" },
      { text: "Enviar pedido", onPress: async () => {
        if (lock.current) return;
        lock.current = true; setBusy(true); setNote("");
        try {
          const response = await dispatchOrder(id);
          if (response.status === "pronto_faturar") setOrder(current => current ? { ...current, statusInterno: response.status } : null);
          setNote(response.status === "pronto_faturar" ? "Pedido liberado para faturar no Omie." : "Atualize para conferir o resultado do envio.");
        } catch (e) {
          setNote(errorText(e, "Envio sem confirmação. Confira as etapas antes de tentar novamente."));
        } finally {
          await reload().catch(() => { setStepList(null); });
          lock.current = false; setBusy(false);
        }
      } },
    ]);
  }

  const secureApi = /^https:\/\//i.test(process.env.EXPO_PUBLIC_API_URL ?? "");
  const blocking = stepList?.some(step => ["SENDING", "UNCERTAIN"].includes(step.state));
  const status = order?.statusInterno;
  const targets = order ? conferenceTargets(order) : [];
  return <SafeAreaView style={styles.page}>
    <View style={styles.top}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voltar aos pedidos" style={styles.back} onPress={() => router.replace(conferenceOnly ? "/fila-conferencia" : "/pedidos")}>
        <Text style={styles.buttonText}>‹ Voltar</Text>
      </TouchableOpacity>
      <Text style={styles.title}>Conferência do pedido</Text>
    </View>
    {loading ? <ActivityIndicator color="#9cddff" /> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
      {order && <View style={styles.card}>
        <Text style={styles.title}>Pedido {order.numeroPedido}</Text>
        <Text style={styles.text}>{order.nomeCliente || `Cliente ${order.cliente}`}</Text>
        <Text style={styles.detail}>{orderStatusLabel(status)}</Text>
      </View>}
      {!!note && <Text accessibilityLiveRegion="polite" style={styles.note}>{note}</Text>}
      {supervisor && status === "separado" && <View style={styles.card}>
        <Text style={styles.detail}>{order?.conferenceAssigneeId ? "Conferente atribuído" : "Nenhum conferente atribuído"}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.selector} onPress={() => void chooseConferent()}>
          <Text style={styles.buttonText}>Selecionar conferente</Text>
        </TouchableOpacity>
        {assignees?.length === 0 && <Text style={styles.detail}>Nenhum conferente ativo disponível.</Text>}
        {assignees?.map(user => <TouchableOpacity accessibilityRole="button" key={user.id} disabled={busy}
          style={styles.selector} onPress={() => void saveAssignee(user)}>
          <Text style={styles.buttonText}>{user.id === order?.conferenceAssigneeId ? "✓ " : ""}Atribuir a {user.name}</Text>
        </TouchableOpacity>)}
      </View>}
      {status === "separado" && <>
        <Text style={styles.detail}>Confira o produto físico, a quantidade e o lote. O campo de lote aceita bipagem ou digitação.</Text>
        {!manual && targets.map(target => {
          const input = inputs[target.reservationId] ?? empty;
          return <View key={target.reservationId} style={styles.card}>
            <Text style={styles.name}>{target.name}</Text>
            <Text style={styles.detail}>Lote {target.lot} · {target.quantity} {target.unit ?? ""} · Val. {target.expiry ?? "—"}</Text>
            <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: input.productConfirmed }} disabled={busy} style={styles.selector}
              onPress={() => edit(target.reservationId, { productConfirmed: !input.productConfirmed })}>
              <Text style={styles.buttonText}>{input.productConfirmed ? "✓ Produto conferido" : "Confirmar produto físico"}</Text>
            </TouchableOpacity>
            <View style={styles.line}>
              <TextInput accessibilityLabel={`Bipagem do lote ${target.lot}`} placeholder="Bipe ou digite lote" placeholderTextColor="#9eb9d3"
                autoCorrect={false} autoCapitalize="none" maxLength={100} style={[styles.input, styles.lot]}
                editable={!busy} value={input.lot} onChangeText={lot => edit(target.reservationId, { lot })} />
              <TextInput accessibilityLabel={`Quantidade conferida do lote ${target.lot}`} placeholder="Qtd." placeholderTextColor="#9eb9d3"
                keyboardType="number-pad" maxLength={10} style={[styles.input, styles.amount]}
                editable={!busy} value={input.quantity} onChangeText={quantity => edit(target.reservationId, { quantity })} />
            </View>
            {!!rowErrors[target.reservationId] && <Text style={styles.error}>{rowErrors[target.reservationId]}</Text>}
          </View>;
        })}
        <TouchableOpacity accessibilityRole="button" style={styles.selector} disabled={busy} onPress={() => setManual(!manual)}>
          <Text style={styles.buttonText}>{manual ? "Voltar pra conferência por lote" : "Usar conferência manual (exceção)"}</Text>
        </TouchableOpacity>
        {manual && <View style={styles.card}>
          <Text style={styles.detail}>Use só se você conferiu fisicamente todos os produtos, lotes e quantidades.</Text>
          <TextInput accessibilityLabel="Motivo da conferência manual" placeholder="Motivo obrigatório" placeholderTextColor="#9eb9d3"
            style={[styles.input, styles.manual]} multiline maxLength={300} value={reason} editable={!busy} onChangeText={setReason} />
        </View>}
        <View style={styles.card}>
          <Text style={styles.name}>Volumes da NF-e</Text>
          <Text style={styles.detail}>Quantidade de volumes</Text>
          <TextInput accessibilityLabel="Quantidade de volumes" placeholder="Ex.: 50" placeholderTextColor="#9eb9d3"
            keyboardType="number-pad" maxLength={9} style={styles.input} editable={!busy}
            value={volumeCount} onChangeText={value => { setVolumeCount(value); setVolumeError(""); }} />
          <Text style={styles.detail}>Localização no estoque (Marca da NF-e)</Text>
          <TextInput accessibilityLabel="Localização no estoque" placeholder="Ex.: E-4,8" placeholderTextColor="#9eb9d3"
            maxLength={60} autoCorrect={false} autoCapitalize="characters" style={styles.input} editable={!busy}
            value={stockLocation} onChangeText={value => { setStockLocation(value); setVolumeError(""); }} />
          <Text style={styles.detail}>Espécie: VOLUMES · Numeração: {order?.numeroPedido}</Text>
          {!!volumeError && <Text accessibilityLiveRegion="polite" style={styles.error}>{volumeError}</Text>}
        </View>
        <TouchableOpacity accessibilityRole="button" disabled={busy} style={[styles.primary, busy && styles.disabled]} onPress={save}>
          <Text style={styles.primaryText}>{busy ? "Registrando..." : "Registrar conferência"}</Text>
        </TouchableOpacity>
      </>}
      {!!order && status !== "separado" && <>
        {stepList?.map(step => <View key={step.sequence} style={styles.card}>
          <Text style={styles.name}>{actionNames[step.action] ?? "Etapa do envio"} · {stateNames[step.state] ?? step.state}</Text>
          {step.lotId != null && <Text style={styles.detail}>Lote ID {step.lotId} · Qtd. {step.quantity ?? "—"}{step.movementId ? ` · Movimento ${step.movementId}` : ""}</Text>}
          {!!step.reason && <Text style={styles.detail}>{step.reason}</Text>}
        </View>)}
        {blocking && <Text style={styles.error}>Há uma etapa sem confirmação. Concilie no sistema antes de reenviar.</Text>}
        {status === "envio_faturamento" && stepList === null && <Text style={styles.error}>Não foi possível conferir as etapas. Atualize antes de reenviar.</Text>}
        {status === "pronto_faturar" && <Text style={styles.note}>O faturamento e a emissão da NF-e são feitos no Omie.</Text>}
        {!secureApi && ["conferido","envio_faturamento"].includes(status ?? "") && <Text style={styles.detail}>Esta versão de teste usa HTTP. Para dar baixa real, envie pelo PWA em HTTPS.</Text>}
        {secureApi && !blocking && (status === "conferido" || (status === "envio_faturamento" && stepList !== null && stepList.length > 0)) &&
          <TouchableOpacity accessibilityRole="button" style={[styles.primary, busy && styles.disabled]} disabled={busy} onPress={askDispatch}>
            <Text style={styles.primaryText}>{busy ? "Aguarde..." : status === "conferido" ? "Enviar para faturar" : "Retomar envio para faturar"}</Text>
          </TouchableOpacity>}
      </>}
      <TouchableOpacity accessibilityRole="button" style={styles.selector} disabled={busy} onPress={refresh}>
        <Text style={styles.buttonText}>Atualizar pedido</Text>
      </TouchableOpacity>
    </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#101d3a" },
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10 },
  back: { padding: 7, minHeight: 44, justifyContent: "center" },
  scroll: { padding: 10, gap: 8, paddingBottom: 22 },
  title: { color: "#e1f3ff", fontSize: 18, fontWeight: "700", flexShrink: 1 },
  card: { padding: 9, gap: 6, borderRadius: 8, backgroundColor: "#17284a" },
  name: { color: "#e1f3ff", fontSize: 14, fontWeight: "700" },
  text: { color: "#e1f3ff", fontSize: 14 },
  detail: { color: "#bad2e8", fontSize: 13 },
  note: { color: "#9cddff", fontSize: 13, paddingVertical: 4 },
  error: { color: "#ffa5a5", fontSize: 13 },
  selector: { minHeight: 44, paddingVertical: 7, paddingHorizontal: 9, justifyContent: "center", borderRadius: 7, backgroundColor: "#233b63" },
  line: { flexDirection: "row", gap: 6 },
  input: { minHeight: 44, fontSize: 14, padding: 6, borderColor: "#45658a", borderWidth: 1, borderRadius: 6, color: "#e1f3ff" },
  lot: { flex: 1, minWidth: 95 },
  amount: { width: 68 },
  manual: { minHeight: 64 },
  primary: { minHeight: 44, padding: 8, backgroundColor: "#9cddff", borderRadius: 7, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#d6ecff", fontSize: 13, fontWeight: "600" },
  primaryText: { color: "#0a1630", fontSize: 14, fontWeight: "700" },
  disabled: { opacity: 0.6 },
});
