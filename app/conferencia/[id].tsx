import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Button from "@/components/button";
import { Alert } from "@/services/feedback";
import { getUser } from "@/services/auth";
import { dispatchOmieOrder, orderStatusLabel, type SincOrder } from "@/services/Order";
import { assignChecker, conferenceLines, confirmAndDispatch, getDispatchStages, getCheckers, getConferenceOrder, validScan,
  type Checker, type Entry, type Scan } from "@/services/conference";

export default function ConferenceDetail() {
  const {id} = useLocalSearchParams<{id: string}>();
  const router = useRouter();
  const [order, setOrder] = useState<SincOrder>();
  const [checkers, setCheckers] = useState<Checker[]>([]);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [volumes, setVolumes] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [stages, setStages] = useState<Awaited<ReturnType<typeof getDispatchStages>>>([]);
  const [uncertain, setUncertain] = useState(false);
  useEffect(() => {
    let active = true;
    setOrder(undefined);
    setError("");
    setEntries({});
    setVolumes("");
    setLocation("");
    setUncertain(false);
    setStages([]);
    setCheckers([]);
    getConferenceOrder(id).then(async row => {
      if (!active) return;
      setOrder(row);
      if (row.statusInterno === "envio_faturamento") {
        const steps = await getDispatchStages(id).catch(() => []);
        if (active) setStages(steps);
      }
      const user = await getUser();
      if (row.statusInterno === "separado" && ["ADMIN", "SUPERVISOR"].includes(user?.role ?? "")) {
        const users = await getCheckers().catch(() => []);
        if (active) setCheckers(users.filter(u => u.id !== row.userId));
      }
    }).catch(() => { if (active) setError("Pedido indisponível para conferência. Volte à fila e atualize."); });
    return () => {active = false;};
  }, [id]);

  const lines = order ? conferenceLines(order) : [];
  const scans = lines.map(line => validScan(line, entries[line.reservation.id])).filter((s): s is Scan => !!s);
  const pending = order?.statusInterno === "separado";
  const ready = lines.length > 0 && scans.length === lines.length && /^[1-9]\d{0,8}$/.test(volumes) && !!location.trim();
  const back = () => router.replace("/(tabs)/conferencia");

  function change(key: string, field: keyof Entry, value: string) {
    setEntries(prev => ({...prev, [key]: {...(prev[key] ?? {lot:"",quantity:""}), [field]:value}}));
  }

  async function assign(userId: string) {
    if (busy) return;
    setBusy(true);
    try { setOrder(await assignChecker(id, userId)); }
    catch (e: any) { Alert.alert("Atribuição não concluída", e.response?.data?.message ?? "Atualize a fila e tente novamente."); }
    finally { setBusy(false); }
  }

  const blocked = stages.some(step => ["SENDING", "UNCERTAIN"].includes(step.state));
  const resuming = order?.statusInterno === "envio_faturamento";
  const canResume = !uncertain && (order?.statusInterno === "conferido" ||
    (resuming && stages.length > 0 && !blocked));

  function confirm() {
    if (!order || busy || sending.current || uncertain || (pending ? !ready : !canResume)) return;
    Alert.alert(pending ? `Confirmar pedido ${order.numeroPedido}?` : `Retomar pedido ${order.numeroPedido}?`,
      "O sistema dará baixa real dos lotes no iApp, registrará a rastreabilidade e moverá o pedido para Faturamento no Omie. Baixas já confirmadas serão preservadas.",
      [{text:"Voltar",style:"cancel"}, {text: pending ? "Confirmar e enviar" : "Retomar envio",style:"destructive",onPress:async () => {
        if (sending.current) return;
        sending.current = true;
        setBusy(true);
        try {
          const result = pending
            ? await confirmAndDispatch(id, scans, Number(volumes), location.trim())
            : await dispatchOmieOrder(id);
          if (result.status !== "pronto_faturar" || result.orderId !== id) throw new Error("Resposta inesperada");
          setOrder({...order,statusInterno:result.status});
          Alert.alert("Pedido pronto para faturar", "Baixas registradas no iApp e no relatório de rastreabilidade. Pedido movido para Faturamento no Omie.");
        } catch (e: any) {
          const current = await getConferenceOrder(id).catch(() => null);
          if (current) setOrder(current);
          if (current?.statusInterno === "pronto_faturar") {
            Alert.alert("Envio confirmado", "O pedido já está pronto para faturar no Omie.");
            return;
          }
          const saved = current && current.statusInterno !== "separado";
          if (!current || saved || !e.response) setUncertain(true);
          Alert.alert(saved ? "Conferência salva, envio pendente" : "Confirmação não concluída",
            e.response?.data?.message ?? "Atualize a fila para verificar o andamento antes de tentar novamente.");
        } finally {
          sending.current = false;
          setBusy(false);
        }
      }}]);
  }

  return <SafeAreaView style={s.screen}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable style={s.back} accessibilityRole="button" onPress={back} disabled={busy}>
        <Ionicons name="chevron-back" color="#93d5ff" size={22}/><Text style={s.link}>Conferência</Text>
      </Pressable>
      {error ? <Text style={s.warn}>{error}</Text> : !order ? <ActivityIndicator color="#93d5ff"/> :
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <Text style={s.title}>Pedido {order.numeroPedido}</Text>
        <Text style={s.sub}>{order.nomeCliente || `Cliente ${order.cliente}`}</Text>
        <Text style={s.link}>{pending ? `${scans.length} de ${lines.length} lotes conferidos` : orderStatusLabel(order.statusInterno)}</Text>
        {pending && checkers.length > 0 && <View style={s.card}>
          <Text style={s.heading}>Conferente</Text>
          {checkers.map(u => <Pressable key={u.id} disabled={busy || u.id === order.conferenceAssigneeId}
            onPress={() => assign(u.id)}><Text style={s.link}>{u.id === order.conferenceAssigneeId ? "✓ " : ""}{u.name}</Text></Pressable>)}
        </View>}
        {lines.map(line => {
          const {item, reservation:r} = line;
          const entry = entries[r.id];
          const valid = validScan(line, entry);
          return <View key={r.id} style={[s.card, !!valid && s.done]}>
            <Text style={s.heading}>{item.nomeProduto || `Produto ${item.produto}`}</Text>
            <Text style={s.sub}>Lote {r.lote} · {r.separatedQuantity} {item.unidade}</Text>
            <Text style={s.sub}>Validade: {r.dataValidade?.slice(0, 10).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1") || "Não informada"}</Text>
            {!!r.localizacao && <Text style={s.sub}>{r.localizacao}</Text>}
            {pending && <>
              <View style={s.fields}>
                <TextInput style={[s.input,{flex:2}]} accessibilityLabel={`Lote do produto ${item.produto}`}
                  placeholder="Bipe ou digite o lote" placeholderTextColor="#91a5bf" autoCorrect={false}
                  editable={!busy} value={entry?.lot ?? ""} onChangeText={v => change(r.id,"lot",v)} />
                <TextInput style={[s.input,{flex:1}]} accessibilityLabel={`Quantidade do lote ${r.lote}`}
                  placeholder="Qtd." placeholderTextColor="#91a5bf" keyboardType="number-pad"
                  editable={!busy} value={entry?.quantity ?? ""} onChangeText={v => change(r.id,"quantity",v)} />
              </View>
              {valid ? <Text style={s.ok}>✓ Lote e quantidade conferem</Text> :
                !!entry?.lot && !!entry.quantity && <Text style={s.warn}>Lote ou quantidade divergente.</Text>}
            </>}
          </View>;
        })}
        {pending && <>
          <View style={s.card}>
            <Text style={s.heading}>Volumes e localização</Text>
            <TextInput style={s.input} editable={!busy} value={volumes} onChangeText={setVolumes}
              accessibilityLabel="Quantidade de volumes" keyboardType="number-pad" maxLength={9}
              placeholder="Quantidade de volumes" placeholderTextColor="#91a5bf"/>
            <TextInput style={s.input} editable={!busy} value={location} onChangeText={setLocation} maxLength={60}
              accessibilityLabel="Localização no estoque" placeholder="Localização no estoque" placeholderTextColor="#91a5bf"/>
          </View>
          <Button title="Confirmar e enviar" disabled={!ready || busy || uncertain} loading={busy} onPress={confirm}/>
          <Text style={s.sub}>Ao confirmar, o sistema baixa os lotes no iApp, registra a rastreabilidade e envia o pedido para Faturamento no Omie.</Text>
        </>}
        {canResume && <Button title="Retomar envio" loading={busy} onPress={confirm}/>}
        {resuming && stages.length > 0 && <Text style={s.sub}>Baixas confirmadas: {stages.filter(step => step.action === "DEBIT" && step.state === "CONFIRMED" && step.movementId).length} de {stages.filter(step => step.action === "DEBIT").length}</Text>}
        {(uncertain || (resuming && !canResume)) && <Text style={s.warn}>Confira os movimentos no iApp e a etapa no Omie antes de reenviar.</Text>}
      </ScrollView>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen:{flex:1,backgroundColor:"#0a0e24"},
  content:{padding:18,gap:12,paddingBottom:48},
  back:{padding:16,flexDirection:"row",alignItems:"center",gap:4},
  title:{fontSize:25,fontWeight:"700",color:"#fff"},
  link:{color:"#93d5ff",fontWeight:"600",fontSize:16},
  heading:{fontSize:17,color:"#edf4ff",fontWeight:"600"},
  sub:{color:"#becde2",fontSize:15},
  card:{borderWidth:1,borderColor:"#26385a",borderRadius:14,backgroundColor:"#151e39",padding:14,gap:10},
  fields:{flexDirection:"row",gap:8},
  input:{color:"#fff",fontSize:16,backgroundColor:"#0b132b",borderColor:"#415980",borderRadius:9,borderWidth:1,minHeight:48,padding:10},
  done:{borderColor:"#47bc9e"},
  ok:{color:"#72e6bc"},
  warn:{color:"#ffcb86",padding:8},
});
