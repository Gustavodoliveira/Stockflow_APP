import { Action, InventoryScreen, inventoryError, inventoryLabels, moment, quantity, ui } from "@/components/inventory-ui";
import { getInventoryCounts, InventoryCount } from "@/services/InventoryApi";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";

export default function InventoryHistory() {
  const router = useRouter();
  const [records, setRecords] = useState<InventoryCount[]>([]);
  const [page, setPage] = useState(0), [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const generation = useRef(0), inFlight = useRef(false);
  const load = useCallback(async (target = 0) => {
    if (target > 0 && inFlight.current) return;
    const run = ++generation.current; inFlight.current = true; setLoading(true); setError("");
    try {
      const result = await getInventoryCounts(target);
      if (run !== generation.current) return;
      setRecords(old => target === 0 ? result.content : [...old, ...result.content.filter(c => !old.some(r => r.id === c.id))]);
      setPage(result.page); setTotalPages(result.totalPages);
    } catch (e) { if (run === generation.current) setError(inventoryError(e)); }
    finally { if (run === generation.current) { setLoading(false); inFlight.current = false; } }
  }, []);
  useFocusEffect(useCallback(() => { void load(); return () => { generation.current++; inFlight.current = false; }; }, [load]));
  return <InventoryScreen title="Contagem e cadastro de lotes">
    <Text style={ui.text}>Selecione o produto, informe o lote e registre a quantidade física encontrada.</Text>
    <Action title="Nova contagem / cadastrar lote" onPress={() => router.push("/inventory/new")} />
    <View style={ui.row}><Text style={[ui.label, { flex: 1 }]}>Histórico da equipe</Text><TouchableOpacity onPress={() => load()} disabled={loading}><Text style={ui.link}>Atualizar</Text></TouchableOpacity></View>
    {!!error && <Text accessibilityLiveRegion="polite" style={ui.error}>{error}</Text>}
    {loading && records.length === 0 && <Text style={ui.text}>Carregando contagens...</Text>}
    {!loading && !error && records.length === 0 && <Text style={ui.hint}>Nenhuma contagem registrada.</Text>}
    {records.map(record => <TouchableOpacity key={record.id} style={ui.card} onPress={() => router.push({ pathname: "/inventory/[id]", params: { id: record.id } })}>
      <Text style={ui.product}>{record.productName}</Text><Text style={ui.badge}>{inventoryLabels[record.state]}</Text>
      <Text style={ui.text}>Lote {record.lot} · {record.warehouseName}</Text>
      <Text style={ui.text}>Contado: {quantity(record.countedQuantity)} {record.unit} · Diferença: {quantity(record.difference)}</Text>
      <Text style={ui.hint}>Contagem por {record.createdByName} · {moment(record.createdAt)}</Text>
      {record.registeredAt && <Text style={ui.success}>Cadastro por {record.registeredByName} · {moment(record.registeredAt)}</Text>}
    </TouchableOpacity>)}
    {page + 1 < totalPages && <Action secondary title="Carregar mais" busy={loading} onPress={() => load(page + 1)} />}
    {!!error && <Action secondary title="Tentar novamente" busy={loading} onPress={() => load()} />}
  </InventoryScreen>;
}
