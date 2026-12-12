import { Alert } from "@/services/feedback";
import { inConference, getRawOrder, saveOrderSeparation, refreshOrderProductLots, cancelOrder, markOrderBilled, scanOrderLot, downloadOrderReceipt, orderStatusLabel, SincOrder, SeparationRequest } from "@/services/Order";
import { getUser } from "@/services/auth";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function SeparacaoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [pedido, setPedido] = useState<SincOrder | null>(null);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [canConfer, setCanConfer] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [scans, setScans] = useState<Record<string, string>>({});
  const [scanErrors, setScanErrors] = useState<Record<string, string>>({});

  function hydrate(order: SincOrder) {
    setPedido(order);
    const next: Record<string, string> = {}, nextNotes: Record<string, string> = {};
    order.itens.forEach(item => {
      nextNotes[item.id] = item.separationNote ?? "";
      item.reservas?.forEach(r => { next[r.id] = String(r.separatedQuantity ?? 0); });
    });
    setQuantities(next); setNotes(nextNotes); setScans({}); setScanErrors({});
  }

  useEffect(() => {
    let active = true;
    (async () => {
      if (!id) { setError("Pedido não informado."); setLoading(false); return; }
      try {
        const [order, user] = await Promise.all([getRawOrder(id), getUser()]);
        if (!active) return;
        hydrate(order);
        setIsAdmin(user?.role === "ADMIN");
        setCanConfer(user?.role === "ADMIN" || user?.role === "SUPERVISOR"
          || (user?.role === "CONFERENT" && user.id === order.conferenceAssigneeId));
        setCanEdit(!inConference(order) && !["cancelado", "faturado", "conferido", "envio_faturamento", "pronto_faturar"].includes(order.statusInterno ?? "") && !!order.userId && !!user && (user.role === "ADMIN" || user.id === order.userId));
        setCanCancel(!["cancelado", "faturado", "conferido", "envio_faturamento", "pronto_faturar"].includes(order.statusInterno ?? "") && !!user && (user.role === "ADMIN" || user.id === order.userId));
      } catch { if (active) setError("Não foi possível carregar o pedido. Volte e tente novamente."); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [id]);

  function quantity(reservationId: string): number {
    const text = quantities[reservationId] ?? "0";
    return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : 0;
  }
  async function scan(reservationId: string, lot: string, reserved: number) {
    if (!pedido || !canEdit || saving || scanning || refreshing) return;
    const amountText = quantities[reservationId] ?? "0";
    const amount = amountText === "0" ? reserved : Number(amountText);
    if (!/^\d+$/.test(amountText) || !Number.isSafeInteger(amount) || amount <= 0 || amount > reserved) {
      setScanErrors(previous => ({ ...previous, [reservationId]: `Informe uma quantidade de 1 a ${reserved}.` })); return;
    }
    setScanning(reservationId);
    try {
      const result = await scanOrderLot(pedido.id, reservationId, scans[reservationId] ?? "", amount);
      setQuantities(previous => ({ ...previous, [reservationId]: String(result.quantity) }));
      setPedido(previous => previous ? { ...previous, itens: previous.itens.map(item => ({ ...item,
        reservas: item.reservas?.map(r => r.id === reservationId ? { ...r, scannedLot: result.scannedLot,
          scannedAt: result.scannedAt, scannedBy: result.actorName, scannedQuantity: result.quantity } : r),
      })) } : previous);
      setScans(previous => ({ ...previous, [reservationId]: "" }));
      setScanErrors(previous => ({ ...previous, [reservationId]: "" }));
    } catch (e: any) { setScanErrors(previous => ({ ...previous, [reservationId]: e?.response?.data?.message ?? "Bipagem não registrada. Confira a conexão e tente novamente." })); }
    finally { setScanning(null); }
  }
  async function downloadReceipt() {
    if (!pedido || downloading) return;
    setDownloading(true);
    try { await downloadOrderReceipt(pedido.id); }
    catch (e) { Alert.alert("Não foi possível abrir o cupom", (e as Error).message); }
    finally { setDownloading(false); }
  }
  const totalMissing = pedido?.itens.reduce((sum, item) => sum + Math.max(0, item.qtde -
    (item.reservas ?? []).reduce((amount, r) => amount + quantity(r.id), 0)), 0) ?? 0;

  function buildRequest(submitForCheck: boolean): SeparationRequest {
    if (!pedido) throw new Error("Pedido não carregado.");
    return { submitForCheck, items: pedido.itens.map(item => ({
        itemId: item.id, note: notes[item.id] ?? "", reservations: (item.reservas ?? []).map(r => {
          const text = quantities[r.id] ?? "0", amount = Number(text);
          if (!/^\d+$/.test(text) || !Number.isSafeInteger(amount) || amount > r.quantity)
            throw new Error(`Informe uma quantidade de 0 a ${r.quantity} para o lote ${r.lote}.`);
          if (amount > 0 && (!r.scannedLot || amount > (r.scannedQuantity ?? 0)))
            throw new Error(`Bipe o lote ${r.lote} para confirmar esta quantidade.`);
          return { reservationId: r.id, separatedQuantity: amount };
        }),
      })) };
  }

  async function save(submitForCheck: boolean) {
    if (!pedido || !canEdit || saving || scanning || refreshing) return;
    let request: SeparationRequest;
    try { request = buildRequest(submitForCheck); }
    catch (e) { Alert.alert("Quantidade inválida", (e as Error).message); return; }
    setSaving(true);
    try {
      const saved = await saveOrderSeparation(pedido.id, request);
      hydrate(saved);
      if (submitForCheck && inConference(saved)) {
        setCanEdit(false);
        router.replace(canConfer ? "/(tabs)/conferencia" : "/(tabs)/pedidos");
        Alert.alert("Separação concluída", `Pedido ${saved.numeroPedido} enviado para a fila de conferência.`,
          [{text: "Abrir cupom 80 mm", onPress: () => { void downloadReceipt(); }}, {text: "OK"}]);
        return;
      }
      Alert.alert("Salvo", submitForCheck
        ? `${orderStatusLabel(saved.statusInterno)}. OK. Separação registrada. A separação não movimenta estoque.`
        : "Andamento da separação salvo.",
        submitForCheck ? [{ text: "Abrir cupom 80 mm", onPress: () => { void downloadReceipt(); } },
          { text: "Voltar aos pedidos", onPress: () => router.replace("/(tabs)/pedidos") }] : undefined);
    } catch (e: any) { Alert.alert("Não foi possível salvar", e?.response?.data?.message ?? "Verifique a conexão e tente novamente."); }
    finally { setSaving(false); }
  }

  async function refreshProduct(itemId: string) {
    if (!pedido || !canEdit || saving || scanning || refreshing) return;
    let draft: SeparationRequest;
    try { draft = buildRequest(false); }
    catch (e) { Alert.alert("Salve a separação", (e as Error).message); return; }
    setRefreshing(itemId);
    try {
      await saveOrderSeparation(pedido.id, draft);
      const updated = await refreshOrderProductLots(pedido.id, itemId);
      hydrate(updated);
      const item = updated.itens.find(product => product.id === itemId);
      Alert.alert("Busca concluída", item && item.reservedQuantity < item.qtde
        ? `Ainda faltam lotes para ${item.qtde - item.reservedQuantity} ${item.unidade ?? ""}. O andamento foi preservado.`
        : "Lotes disponíveis reservados. Continue a separação.");
    } catch (e: any) { Alert.alert("Não foi possível atualizar os lotes", e?.response?.data?.message ?? "O andamento salvo foi preservado. Tente novamente."); }
    finally { setRefreshing(null); }
  }

  function confirmBilled() {
    if (!pedido || !isAdmin || saving || scanning || refreshing) return;
    Alert.alert("Confirmar pedido faturado?", "Confirme que o pedido já foi faturado e o saldo dos lotes atualizado no iApp. Esta ação libera as reservas internas do Stockflow e bloqueia alterações na separação."
      + (pedido.statusInterno === "separado_com_pendencias" ? " Há pendências de separação registradas neste pedido; confira os dados no iApp." : ""), [
      { text: "Voltar", style: "cancel" },
      { text: "Marcar como faturado", onPress: async () => {
        setSaving(true);
        try {
          hydrate(await markOrderBilled(pedido.id)); setCanEdit(false); setCanCancel(false);
          Alert.alert("Faturado", "Status registrado e reservas liberadas no Stockflow. O histórico e o cupom foram preservados.");
        } catch (e: any) { Alert.alert("Não foi possível registrar o faturamento", e?.response?.data?.message ?? "Confira a conexão e tente novamente."); }
        finally { setSaving(false); }
      } },
    ]);
  }

  function confirmCancel() {
    if (!pedido || !canCancel || saving || scanning || refreshing) return;
    if (!cancelReason.trim()) { Alert.alert("Informe o motivo", "Preencha o motivo do cancelamento."); return; }
    Alert.alert("Cancelar pedido no Stockflow?", `As reservas locais serão liberadas. O pedido no ${pedido.orderSource === "OMIE" ? "Omie" : "iApp"} continuará inalterado.`, [
      { text: "Voltar", style: "cancel" },
      { text: "Cancelar pedido", style: "destructive", onPress: async () => {
        setSaving(true);
        try { hydrate(await cancelOrder(pedido.id, cancelReason.trim())); setCanEdit(false); setCanCancel(false); Alert.alert("Cancelado", "Pedido cancelado no Stockflow e reservas liberadas."); }
        catch (e: any) { Alert.alert("Não foi possível cancelar", e?.response?.data?.message ?? "Tente novamente."); }
        finally { setSaving(false); }
      } },
    ]);
  }

  return <LinearGradient colors={["#0a0a1a", "#0d0d3b", "#1a0a4a", "#1a3a8a"]} style={styles.gradient}>
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.replace("/(tabs)/pedidos")}><Ionicons name="arrow-back" size={24} color="#7ec8ff" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Separação do pedido</Text>
      </View>
      {loading ? <ActivityIndicator color="#7ec8ff" /> : !pedido ? <Text style={styles.value}>{error}</Text> :
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.value}>Pedido {pedido.numeroPedido}</Text>
          <Text style={styles.label}>{pedido.nomeCliente ?? "Cliente não informado"}</Text>
          <Text style={styles.value}>{orderStatusLabel(pedido.statusInterno)}</Text>
          <Text style={styles.itemSub}>{inConference(pedido) ? (pedido.statusInterno === "separado" ? "Aguardando conferência por outra pessoa." : "Estoque no iApp · Faturamento no Omie") : pedido.statusInterno === "faturado" ? "Faturamento confirmado. Reservas internas liberadas; histórico preservado." : pedido.statusInterno === "cancelado" ? "Pedido cancelado. Reservas liberadas." : !pedido.userId ? "Ao atribuir o separador, o sistema reserva os lotes disponíveis por ordem de validade." : pedido.statusInterno === "aguardando_vinculo" ? "Alguns produtos não têm correspondência única no iApp. Confira o código e a unidade no cadastro." : totalMissing > 0 ? "Há itens faltantes. Busque lotes novamente por produto ou conclua com pendências." : "Todos os itens separados. Conclua para registrar o OK e gerar o cupom."}</Text>
          {pedido.billedAt && <Text style={styles.bipeConfirmed}>Faturamento confirmado por {pedido.billedByName} em {new Date(pedido.billedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</Text>}
          {pedido.statusInterno === "cancelado" && <Text style={styles.bipeError}>Cancelado por {pedido.cancelledByName}{pedido.cancelledAt ? ` em ${new Date(pedido.cancelledAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}: {pedido.cancellationReason}</Text>}
          {!canEdit && !inConference(pedido) && !["cancelado", "faturado", "conferido", "envio_faturamento", "pronto_faturar"].includes(pedido.statusInterno ?? "") && <Text style={styles.bipeError}>{pedido.userId ? "Somente o separador atribuído ou o administrador pode editar." : "Aguardando atribuição de separador."}</Text>}
        </View>
        {pedido.itens.map(item => {
          const reserved = (item.reservas ?? []).reduce((sum, r) => sum + r.quantity, 0);
          const picked = (item.reservas ?? []).reduce((sum, r) => sum + quantity(r.id), 0);
          const missing = Math.max(0, item.qtde - picked);
          return <View key={item.id} style={styles.card}>
            <Text style={styles.itemName}>{item.nomeProduto || `Produto ${item.produto ?? item.omieProductId}`}</Text>
            <Text style={styles.itemQtde}>Pedido: {item.qtde} · Reservado: {reserved} · Separado: {picked} {item.unidade ?? ""}</Text>
            {pedido.userId && item.produto == null && <Text style={styles.bipeError}>Sem correspondência automática no iApp.</Text>}
            {!!pedido.userId && item.produto != null && <Text style={missing > 0 ? styles.bipeError : styles.bipeConfirmed}>Faltante: {missing}</Text>}
            {missing > 0 && canEdit && <TouchableOpacity style={styles.finalizarBtn} disabled={saving || !!scanning || !!refreshing}
              onPress={() => refreshProduct(item.id)}><Text style={styles.finalizarBtnText}>{refreshing === item.id ? "Buscando lotes..." : "Buscar lotes deste produto"}</Text></TouchableOpacity>}
            {!!pedido.userId && item.produto != null && reserved < item.qtde && <Text style={styles.itemSub}>Sem lote disponível para {item.qtde - reserved} {item.unidade ?? ""}.</Text>}
            {(item.reservas ?? []).map(r => <View key={r.id} style={styles.itemRow}>
              <Text style={styles.itemName}>Lote {r.lote}</Text>
              <Text style={styles.itemSub}>Validade: {r.dataValidade ?? "—"} · Local: {r.localizacao ?? "—"}</Text>
              <Text style={styles.itemSub}>Reservado neste lote: {r.quantity}</Text>
              <Text style={styles.label}>Quantidade a separar (confirme bipando)</Text>
              <TextInput accessibilityLabel={`Quantidade separada do lote ${r.lote}`} style={[styles.bipeInput, { minHeight: 44, flex: undefined }]}
                keyboardType="number-pad" value={quantities[r.id] ?? "0"} editable={canEdit && !saving && !scanning && !refreshing}
                onChangeText={text => setQuantities(previous => ({ ...previous, [r.id]: text }))} />
              {canEdit && <View style={styles.bipeRow}>
                <TextInput style={styles.bipeInput} placeholder="Bipe o lote para confirmar a quantidade reservada"
                  placeholderTextColor="#7796b5" value={scans[r.id] ?? ""} editable={!saving && !scanning && !refreshing}
                  onChangeText={text => setScans(previous => ({ ...previous, [r.id]: text }))}
                  onSubmitEditing={() => scan(r.id, r.lote, r.quantity)} autoCapitalize="characters" autoCorrect={false} />
                <TouchableOpacity style={styles.bipeBtn} disabled={saving || !!scanning || !!refreshing} onPress={() => scan(r.id, r.lote, r.quantity)}>
                  <Ionicons name="checkmark" size={22} color="#0a0a1a" />
                </TouchableOpacity>
              </View>}
              {!!r.scannedAt && <Text style={styles.bipeConfirmed}>Bipado: {r.scannedLot} por {r.scannedBy} em {new Date(r.scannedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</Text>}
              {scanning === r.id && <ActivityIndicator color="#7ec8ff" />}
              {!!scanErrors[r.id] && <Text style={styles.bipeError}>{scanErrors[r.id]}</Text>}
            </View>)}
            <Text style={styles.label}>Observação da separação / falta</Text>
            <TextInput style={[styles.bipeInput, { minHeight: 72, flex: undefined }]} placeholder="Ex.: faltam 3 unidades de 1 kg" placeholderTextColor="#7796b5"
              accessibilityLabel={`Observação do produto ${item.nomeProduto ?? item.produto}`} multiline maxLength={500}
              value={notes[item.id] ?? ""} editable={canEdit && !saving && !scanning && !refreshing}
              onChangeText={text => setNotes(previous => ({ ...previous, [item.id]: text }))} />
          </View>;
        })}
        {["separado_com_pendencias", "separado", "aguardando_conferencia", "faturado"].includes(pedido.statusInterno ?? "") &&
          <TouchableOpacity style={styles.finalizarBtn} disabled={downloading} onPress={downloadReceipt}>
            <Text style={styles.finalizarBtnText}>{downloading ? "Abrindo cupom..." : "Baixar / imprimir cupom 80 mm"}</Text>
          </TouchableOpacity>}
        {canConfer && inConference(pedido) &&
          <TouchableOpacity style={styles.finalizarBtn}
            onPress={() => router.push({pathname: "/conferencia/[id]", params: {id: pedido.id}})}>
            <Text style={styles.finalizarBtnText}>Abrir conferência</Text>
          </TouchableOpacity>}
        {isAdmin && pedido.orderSource !== "OMIE" && ["separado", "separado_com_pendencias"].includes(pedido.statusInterno ?? "") &&
          <TouchableOpacity style={[styles.finalizarBtn, styles.finalizarBtnCompleto]} disabled={saving || !!scanning || !!refreshing} onPress={confirmBilled}>
            <Text style={styles.finalizarBtnText}>{saving ? "Registrando..." : "Marcar como faturado e liberar reservas"}</Text>
          </TouchableOpacity>}
        {canCancel && <View style={styles.card}>
          <Text style={styles.label}>Cancelamento no Stockflow</Text>
          <TextInput style={[styles.bipeInput, { flex: undefined, minHeight: 44 }]} value={cancelReason} onChangeText={setCancelReason}
            placeholder="Motivo do cancelamento" placeholderTextColor="#7796b5" maxLength={500} editable={!saving && !scanning && !refreshing} />
          <TouchableOpacity style={styles.finalizarBtn} disabled={saving || !!scanning || !!refreshing} onPress={confirmCancel}>
            <Text style={styles.finalizarBtnText}>Cancelar pedido e liberar reservas</Text>
          </TouchableOpacity>
        </View>}
        {canEdit && pedido.statusInterno !== "aguardando_vinculo" && <>
          <TouchableOpacity style={[styles.finalizarBtn, styles.finalizarBtnIncompleto]} disabled={saving || !!scanning || !!refreshing} onPress={() => save(false)}>
            <Text style={styles.finalizarBtnText}>{saving ? "Salvando..." : "Salvar andamento"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.finalizarBtn, totalMissing ? styles.finalizarBtnIncompleto : styles.finalizarBtnCompleto]}
            disabled={saving || !!scanning || !!refreshing} onPress={() => save(true)}>
            <Text style={styles.finalizarBtnText}>{totalMissing ? "Concluir com pendências" : "Concluir separação (OK)"}</Text>
          </TouchableOpacity>
        </>}
      </ScrollView>}
    </SafeAreaView>
  </LinearGradient>;
}

const styles = StyleSheet.create({
  gradient: { flex: 1 },
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#a8d8ff",
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 16,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1a3a8a",
    gap: 4,
  },
  label: {
    fontSize: 12,
    color: "#7ec8ff",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginTop: 8,
  },
  value: {
    fontSize: 16,
    color: "#e0f0ff",
    fontWeight: "500",
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#a8d8ff",
    marginBottom: 12,
  },
  separadorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  separadorName: {
    flex: 1,
    fontSize: 16,
    color: "#e0f0ff",
    fontWeight: "600",
  },
  changeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#1a3a8a",
  },
  changeBtnText: {
    color: "#7ec8ff",
    fontSize: 14,
    fontWeight: "bold",
  },
  selectBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#7ec8ff",
    borderRadius: 10,
    paddingVertical: 12,
  },
  selectBtnText: {
    color: "#0a0a1a",
    fontWeight: "bold",
    fontSize: 16,
  },
  itemRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  itemRowConfirmed: {
    backgroundColor: "rgba(76,255,143,0.08)",
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#4cff8f",
    paddingLeft: 8,
  },
  itemRowError: {
    backgroundColor: "rgba(255,107,107,0.08)",
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#ff6b6b",
    paddingLeft: 8,
  },
  itemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  itemName: {
    fontSize: 15,
    color: "#e0f0ff",
    fontWeight: "600",
    flex: 1,
  },
  bipeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  bipeInput: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "#1a3a8a",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: "#e0f0ff",
    fontSize: 15,
  },
  bipeBtn: {
    backgroundColor: "#7ec8ff",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  bipeInputError: {
    borderColor: "#ff6b6b",
  },
  bipeError: {
    color: "#ff6b6b",
    fontSize: 13,
    marginTop: 6,
  },
  bipeConfirmed: {
    color: "#4cff8f",
    fontSize: 13,
    marginTop: 4,
    fontWeight: "600",
  },
  finalizarBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 14,
    paddingVertical: 16,
    marginTop: 8,
  },
  finalizarBtnCompleto: {
    backgroundColor: "#4cff8f",
  },
  finalizarBtnIncompleto: {
    backgroundColor: "#f0a500",
  },
  finalizarBtnDisabled: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "#1a3a8a",
  },
  finalizarBtnText: {
    color: "#0a0a1a",
    fontWeight: "bold",
    fontSize: 17,
  },
  finalizarBtnTextDisabled: {
    color: "#557aa0",
  },
  statusTag: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#557aa0",
  },
  statusTagCompleto: {
    borderColor: "#4cff8f",
    backgroundColor: "rgba(76,255,143,0.12)",
  },
  statusTagIncompleto: {
    borderColor: "#f0a500",
    backgroundColor: "rgba(240,165,0,0.12)",
  },
  statusTagSeparacao: {
    borderColor: "#7ec8ff",
    backgroundColor: "rgba(126,200,255,0.12)",
  },
  statusTagText: {
    fontSize: 12,
    fontWeight: "bold",
    color: "#e0f0ff",
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  itemQtde: {
    fontSize: 13,
    color: "#7ec8ff",
    marginTop: 2,
  },
  itemSub: {
    fontSize: 12,
    color: "#a8d8ff",
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalContainer: {
    backgroundColor: "#101a2a",
    borderRadius: 16,
    padding: 24,
    width: 320,
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#a8d8ff",
    marginBottom: 16,
  },
  userOption: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: "#1a3a8a",
    marginBottom: 8,
    alignItems: "center",
  },
  userOptionSelected: { backgroundColor: "#7ec8ff" },
  userOptionText: { color: "#e0f0ff", fontSize: 16 },
  userOptionTextSelected: { color: "#0a0a1a", fontWeight: "bold" },
  closeModalButton: {
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 24,
    borderRadius: 8,
    backgroundColor: "#a8d8ff",
  },
  closeModalText: { color: "#0a0a1a", fontWeight: "bold", fontSize: 16 },
  confirmText: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#7ec8ff",
    marginBottom: 6,
  },
  confirmSub: {
    fontSize: 14,
    color: "#e0f0ff",
    textAlign: "center",
    marginBottom: 20,
  },
  confirmButtons: { flexDirection: "row", gap: 12 },
  btnSave: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#7ec8ff",
    alignItems: "center",
  },
  btnSaveText: { color: "#0a0a1a", fontWeight: "bold", fontSize: 16 },
  btnDelete: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#3a1a2a",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ff6b6b",
  },
  btnDeleteText: { color: "#ff6b6b", fontWeight: "bold", fontSize: 16 },
});
