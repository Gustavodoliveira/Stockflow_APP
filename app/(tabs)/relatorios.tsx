import { Action, displayDate, Field, inventoryError, isoDate, moment, quantity, ui } from "@/components/inventory-ui";
import { getUser } from "@/services/auth";
import { getLotHistory, type LotHistory, getOperationalReport, OperationalReport, reportDayOffset, reportToday } from "@/services/ReportsApi";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Period = "today" | "week" | "month";
function periodDates(period: Period) {
  const end = reportToday();
  return { start: period === "today" ? end : period === "week" ? reportDayOffset(end, -6) : `${end.slice(0, 7)}-01`, end };
}
export default function ReportsScreen() {
  const [trace, setTrace] = useState(false);
  const initial = periodDates("month");
  const [start, setStart] = useState(displayDate(initial.start)), [end, setEnd] = useState(displayDate(initial.end));
  const [report, setReport] = useState<OperationalReport | null>(null), [error, setError] = useState("");
  const [loading, setLoading] = useState(false), [allowed, setAllowed] = useState<boolean | null>(null);
  const [hideEmpty, setHideEmpty] = useState(false);
  const generation = useRef(0), currentRange = useRef(initial), initialized = useRef(false);

  const load = useCallback(async (from: string, to: string) => {
    const run = ++generation.current; setLoading(true); setError(""); setReport(null);
    try {
      const user = await getUser();
      if (run !== generation.current) return;
      const canView = ["ADMIN", "SUPERVISOR"].includes(user?.role.replace(/^ROLE_/, "") ?? "");
      setAllowed(canView);
      if (!canView) return;
      const result = await getOperationalReport(from, to);
      if (run === generation.current) setReport(result);
    } catch (e) { if (run === generation.current) setError(inventoryError(e)); }
    finally { if (run === generation.current) setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => {
    const selected = initialized.current ? currentRange.current : periodDates("month");
    if (!initialized.current) { initialized.current = true; setStart(displayDate(selected.start)); setEnd(displayDate(selected.end)); currentRange.current = selected; }
    void load(selected.start, selected.end);
    return () => { generation.current++; };
  }, [load]));
  function invalidate() { generation.current++; setLoading(false); setReport(null); setError(""); }
  function preset(period: Period) {
    const selected = periodDates(period); currentRange.current = selected;
    setStart(displayDate(selected.start)); setEnd(displayDate(selected.end)); void load(selected.start, selected.end);
  }
  function apply() {
    try {
      const from = isoDate(start), to = isoDate(end);
      if (!from || !to) throw new Error("Informe as duas datas do período.");
      if (from > to) throw new Error("A data final deve ser igual ou posterior à inicial.");
      if ((Date.parse(to) - Date.parse(from)) / 86400000 > 365) throw new Error("Selecione no máximo 366 dias.");
      currentRange.current = { start: from, end: to }; void load(from, to);
    } catch (e) { setError(e instanceof Error ? e.message : "Confira as datas."); }
  }
  const days = report?.daily.filter(day => !hideEmpty || day.completedProductionOrders > 0 || day.separatedOrders > 0) ?? [];
  return <SafeAreaView style={ui.root}><ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
    <Text style={ui.title}>Relatórios</Text>
    {allowed && <View style={styles.presets}>
      {["Operações", "Rastreabilidade"].map((label, index) => <TouchableOpacity key={label}
        accessibilityRole="tab" accessibilityState={{selected: trace === !!index}}
        onPress={() => setTrace(!!index)} style={[styles.preset, trace === !!index && {backgroundColor:"#304c9c"}]}>
        <Text style={ui.link}>{label}</Text>
      </TouchableOpacity>)}
    </View>}
    {allowed === false ? <Text style={ui.hint}>Relatórios disponíveis para administração e supervisão.</Text> : allowed && trace ? <TraceReport /> : <>
      <View style={styles.presets}>{(["today", "week", "month"] as Period[]).map(period => <TouchableOpacity accessibilityRole="button" key={period} style={styles.preset} onPress={() => preset(period)}><Text style={ui.link}>{period === "today" ? "Hoje" : period === "week" ? "Últimos 7 dias" : "Este mês"}</Text></TouchableOpacity>)}</View>
      <View style={styles.columns}><View style={{ flex: 1 }}><Field label="Data inicial" value={start} onChangeText={value => { invalidate(); setStart(value); }} maxLength={10} placeholder="DD/MM/AAAA" keyboardType="numbers-and-punctuation" /></View>
        <View style={{ flex: 1 }}><Field label="Data final" value={end} onChangeText={value => { invalidate(); setEnd(value); }} maxLength={10} placeholder="DD/MM/AAAA" keyboardType="numbers-and-punctuation" /></View></View>
      <Action title="Consultar período" busy={loading} onPress={apply} />
      {!!error && <Text accessibilityLiveRegion="polite" style={ui.error}>{error}</Text>}
      {report && <>
        <Text style={ui.badge}>{displayDate(report.startDate)} a {displayDate(report.endDate)}</Text>
        <View style={styles.columns}><View style={[ui.card, styles.total]}><Text style={styles.number}>{quantity(report.completedProductionOrders)}</Text><Text style={ui.text}>Ordens de produção concluídas</Text></View>
          <View style={[ui.card, styles.total]}><Text style={styles.number}>{quantity(report.separatedOrders)}</Text><Text style={ui.text}>Pedidos separados</Text></View></View>
        <Text style={ui.hint}>Inclui pedidos finalizados com falta de itens. Com pendências registradas: {quantity(report.separatedOrdersWithShortages)}.</Text>
        <Text style={styles.section}>Resultado por dia</Text>
        <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: hideEmpty }} onPress={() => setHideEmpty(!hideEmpty)}><Text style={ui.link}>{hideEmpty ? "☑" : "☐"} Ocultar dias sem atividade</Text></TouchableOpacity>
        <View style={ui.card}>
          <View style={styles.tableRow}><Text style={[ui.label, styles.date]}>Dia</Text><Text style={[ui.label, styles.cell]}>Produção</Text><Text style={[ui.label, styles.cell]}>Pedidos</Text></View>
          {days.length === 0 && <Text style={ui.hint}>Nenhuma conclusão registrada neste período.</Text>}
          {days.map(day => <View key={day.date} style={styles.tableRow}>
            <Text style={[ui.text, styles.date]}>{displayDate(day.date)}</Text><Text style={[ui.text, styles.cell]}>{quantity(day.completedProductionOrders)}</Text><Text style={[ui.text, styles.cell]}>{quantity(day.separatedOrders)}</Text>
          </View>)}
        </View>
        <Text style={styles.section}>Pedidos por separador</Text>
        {report.byPicker.length === 0 && <Text style={ui.hint}>Nenhum pedido separado no período.</Text>}
        {report.byPicker.map(picker => <View key={picker.pickerId ?? "unattributed"} style={ui.card}>
          <View style={styles.columns}><Text style={[ui.product, { flex: 1 }]}>{picker.pickerName}</Text><Text style={styles.pickerTotal}>{quantity(picker.separatedOrders)}</Text></View>
          <Text style={ui.hint}>Pedidos separados · {quantity(picker.withShortages)} com pendências registradas</Text>
        </View>)}
        <Text style={ui.hint}>Cada documento é contado uma vez, na primeira conclusão registrada, no horário de São Paulo. Faturar ou cancelar posteriormente mantém o histórico da separação realizada.</Text>
        {(report.history.historicalProductionOrders > 0 || report.history.historicalSeparatedOrders > 0) && <View style={ui.card}><Text style={ui.label}>Dados históricos</Text>
          <Text style={ui.hint}>{quantity(report.history.historicalProductionOrders)} produções e {quantity(report.history.historicalSeparatedOrders)} separações do período foram recuperadas de registros antigos. As produções antigas usam a confirmação da integração ou a data de conclusão declarada.</Text>
          {report.history.unattributedSeparatedOrders > 0 && <Text style={ui.hint}>{quantity(report.history.unattributedSeparatedOrders)} pedidos sem identificação histórica do separador aparecem em “Não identificado (histórico)”. As pendências desses registros antigos não puderam ser confirmadas.</Text>}
        </View>}
        {(report.history.completedProductionsWithoutDate > 0 || report.history.separatedOrdersWithoutDate > 0) && <Text style={ui.error}>Fora dos totais por período: {quantity(report.history.completedProductionsWithoutDate)} produções concluídas e {quantity(report.history.separatedOrdersWithoutDate)} pedidos separados/faturados sem data de conclusão recuperável no histórico geral.</Text>}
        <Text style={ui.hint}>Atualizado em {moment(report.generatedAt)} · {report.timeZone}</Text>
      </>}
    </>}
  </ScrollView></SafeAreaView>;
}
function TraceReport() {
  const [lot, setLot] = useState("");
  const [page, setPage] = useState<LotHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function search(offset = 0) {
    if (!lot.trim() || loading) return;
    setLoading(true);
    setError("");
    if (!offset) setPage(null);
    try {
      const result = await getLotHistory(lot.trim(), offset);
      setPage(offset && page ? {...result, itens: [...page.itens, ...result.itens]} : result);
    } catch (e) { setError(inventoryError(e)); }
    finally { setLoading(false); }
  }
  return <>
    <Text style={ui.hint}>Baixas confirmadas no iApp por lote, em todos os períodos.</Text>
    <Field label="Código do lote" value={lot} autoCorrect={false} editable={!loading} maxLength={100}
      onChangeText={value => { setLot(value); setPage(null); setError(""); }}
      onSubmitEditing={() => search()} returnKeyType="search" />
    <Action title="Consultar lote" onPress={() => search()} busy={loading} disabled={!lot.trim()} />
    {!!error && <Text style={ui.error}>{error}</Text>}
    {page?.itens.length === 0 && <Text style={ui.hint}>Nenhuma baixa confirmada para este lote.</Text>}
    {page?.itens.map(row => <View key={row.pedidoId + "-" + row.loteId + "-" + row.produtoId} style={ui.card}>
      <Text style={ui.product}>Pedido {row.pedido} · {row.cliente || row.clienteId}</Text>
      <Text style={ui.text}>{row.produto || row.produtoId} · Quantidade {quantity(row.quantidade)}</Text>
      <Text style={ui.text}>Lote {row.lote} · Validade {displayDate(row.validade) || "—"}</Text>
      <Text style={ui.hint}>Movimento iApp {row.movimentacaoIappId} · {moment(row.registradoEm)}</Text>
    </View>)}
    {page?.proximoOffset != null && <Action secondary title="Ver mais" disabled={loading}
      onPress={() => search(page.proximoOffset ?? 0)} />}
  </>;
}

const styles = StyleSheet.create({
  presets: { flexDirection: "row", gap: 8, flexWrap: "wrap" }, preset: { backgroundColor: "#17264a", padding: 10, borderRadius: 8 },
  columns: { flexDirection: "row", gap: 10, alignItems: "flex-start" }, total: { flex: 1, minHeight: 135 }, number: { color: "#a6d4ff", fontSize: 36, fontWeight: "800" },
  section: { color: "#d9ecff", fontSize: 18, fontWeight: "700", marginTop: 8 }, tableRow: { flexDirection: "row", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#263a5c" },
  date: { flex: 1.4 }, cell: { flex: 1, textAlign: "right" }, pickerTotal: { color: "#a6d4ff", fontSize: 24, fontWeight: "800" },
});
