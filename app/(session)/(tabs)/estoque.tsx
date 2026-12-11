import { canSupervise, normalizeRole } from "@/services/operationalRoles";
import { useRouter } from "expo-router";
import Input from "@/components/input";
import Button from "@/components/button";
import { clearAuth, getUser } from "@/services/auth";
import { Deposito, getDepositos, getLotesByIdentificacao, getLotesByLocalizacao, getLotesByProdutoId, getProdutosByDescription, Lote, Produto } from "@/services/StockApi";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Mode = "produto" | "lote" | "localizacao";
export default function EstoqueScreen() {
  const router = useRouter();
  const [role, setRole] = useState("");
  useEffect(() => { let active = true; void getUser().then(u => { if (active) setRole(normalizeRole(u?.role)); }).catch(() => {}); return () => { active = false; }; }, []);
  const [loggingOut, setLoggingOut] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [mode, setMode] = useState<Mode>("produto");
  const [query, setQuery] = useState("");
  const [warehouses, setWarehouses] = useState<Deposito[]>([]);
  const [warehouse, setWarehouse] = useState<Deposito | null>(null);
  const [warehouseModal, setWarehouseModal] = useState(false);
  const [warehouseError, setWarehouseError] = useState("");
  const [warehouseLoading, setWarehouseLoading] = useState(false);
  const [products, setProducts] = useState<Produto[]>([]);
  const [lots, setLots] = useState<Lote[]>([]);
  const [detailLots, setDetailLots] = useState<Lote[]>([]);
  const [detailProduct, setDetailProduct] = useState<Produto | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [searched, setSearched] = useState(false);
  const generation = useRef(0);
  const productTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const productRequest = useRef<AbortController | null>(null);
  const detailGeneration = useRef(0);
  useEffect(() => { void loadWarehouses(); return () => { generation.current++; detailGeneration.current++; productRequest.current?.abort(); if (productTimer.current !== null) clearTimeout(productTimer.current); }; }, []);

  async function signOut() {
    setLoggingOut(true); setSessionError("");
    try { await clearAuth(); router.replace("/login"); }
    catch { setSessionError("Não foi possível sair. Tente novamente."); }
    finally { setLoggingOut(false); }
  }

  async function loadWarehouses() {
    setWarehouseLoading(true); setWarehouseError("");
    try { setWarehouses(await getDepositos()); }
    catch { setWarehouseError("Não foi possível carregar os galpões. A busca em todos continua disponível."); }
    finally { setWarehouseLoading(false); }
  }
  function reset() {
    if (productTimer.current !== null) clearTimeout(productTimer.current);
    productTimer.current = null;
    productRequest.current?.abort();
    productRequest.current = null;
    generation.current++; detailGeneration.current++;
    setProducts([]); setLots([]); setDetailProduct(null); setDetailLots([]);
    setError(""); setSearched(false); setLoading(false); setDetailLoading(false);
  }
  const search = useCallback(async () => {
    if (productTimer.current !== null) clearTimeout(productTimer.current);
    productTimer.current = null;
    const text = query.trim();
    if (text.length < (mode === "produto" ? 2 : 1)) {
      setError(mode === "produto" ? "Digite pelo menos dois caracteres do produto." : "Informe o lote ou a localização."); return;
    }
    const run = ++generation.current;
    setLoading(true); setError(""); setProducts([]); setLots([]); setSearched(false);
    try {
      if (mode === "produto") {
        productRequest.current?.abort();
        const controller = new AbortController();
        productRequest.current = controller;
        const result = await getProdutosByDescription(text, warehouse?.id, controller.signal);
        if (run === generation.current) setProducts(result);
      } else {
        const result = mode === "lote" ? await getLotesByIdentificacao(text, warehouse?.id) : await getLotesByLocalizacao(text, warehouse?.id);
        if (run === generation.current) setLots(result);
      }
      if (run === generation.current) setSearched(true);
    } catch (e: any) { if (run === generation.current) setError(e?.response?.data?.message ?? "Não foi possível concluir a consulta. Tente novamente."); }
    finally { if (run === generation.current) { setLoading(false); productRequest.current = null; } }
  }, [mode, query, warehouse?.id]);

  useEffect(() => {
    if (mode !== "produto" || query.trim().length < 2) return;
    const timer = setTimeout(() => void search(), 550);
    productTimer.current = timer;
    return () => {
      clearTimeout(timer);
      if (productTimer.current === timer) productTimer.current = null;
    };
  }, [mode, query, search]);

  async function openProduct(product: Produto) {
    const run = ++detailGeneration.current;
    setDetailProduct(product); setDetailLots([]); setDetailError(""); setDetailLoading(true);
    try { const result = await getLotesByProdutoId(product.id, warehouse?.id); if (run === detailGeneration.current) setDetailLots(result); }
    catch { if (run === detailGeneration.current) setDetailError("Não foi possível consultar os lotes deste produto."); }
    finally { if (run === detailGeneration.current) setDetailLoading(false); }
  }
  function warehouseLabel() { return warehouse ? warehouse.descricao || warehouse.identificacao || `Depósito ${warehouse.id}` : "Todos os galpões"; }
  function lotCard(lot: Lote) {
    return <View key={lot.id} style={styles.card}>
      <Text style={styles.cardTitle}>{lot.produtoNome ?? `Produto ${lot.identificacaoProduto || lot.produtoId}`}</Text>
      <Text style={styles.text}>Lote: {lot.identificacao}</Text>
      {!!lot.descricao && <Text style={styles.text}>{lot.descricao}</Text>}
      <Text style={styles.warehouse}>Galpão: {lot.depositoDescricao || (lot.depositoId ? `Depósito ${lot.depositoId}` : "Não informado no iApp")}</Text>
      <Text style={styles.text}>Localização: {lot.localizacao || "Não informada"}</Text>
      <Text style={styles.text}>Validade: {lot.dataValidade || "Não informada"}</Text>
      <Text style={styles.text}>Saldo no iApp: {lot.saldo ?? 0}</Text>
      <Text style={styles.text}>Reservado no Stockflow: {lot.reservado ?? "Não informado"}</Text>
      <Text style={styles.balance}>Disponível para separar: {lot.disponivel ?? "Não informado"}</Text>
    </View>;
  }
  const controls = (
      <View style={styles.controls}>
        <View style={styles.pageHeader}>
          <Text style={styles.title}>Estoque</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Sair da conta" disabled={loggingOut} onPress={signOut} style={styles.signOut}>
            <Ionicons name="log-out-outline" size={18} color="#9edaff" />
            <Text style={styles.signOutText}>{loggingOut ? "Saindo..." : "Sair"}</Text>
          </TouchableOpacity>
        </View>
        {!!sessionError && <Text accessibilityLiveRegion="polite" style={styles.error}>{sessionError}</Text>}
        {canSupervise(role) && <Button title="Contagem e cadastro de lotes" onPress={() => router.push("/inventory")} />}
        {role === "CONFERENT" && <Button title="Voltar à conferência" onPress={() => router.replace("/fila-conferencia")} />}
        <TouchableOpacity accessibilityLabel="Selecionar galpão" style={styles.selector} onPress={() => setWarehouseModal(true)}>
          <Text style={[styles.cardTitle, { flex: 1 }]}>{warehouseLabel()}</Text>
          <Ionicons name="chevron-down" size={20} color="#9edaff" />
        </TouchableOpacity>
        {!!warehouseError && <View><Text style={styles.error}>{warehouseError}</Text><Button title="Carregar galpões novamente" onPress={loadWarehouses} loading={warehouseLoading} /></View>}
        <View style={styles.tabs}>{(["produto", "lote", "localizacao"] as Mode[]).map(option =>
          <TouchableOpacity key={option} style={[styles.tab, mode === option && styles.active]} onPress={() => { reset(); setMode(option); setQuery(""); }}>
            <Text style={styles.tabText}>{option === "produto" ? "Produto" : option === "lote" ? "Lote" : "Localização"}</Text>
          </TouchableOpacity>)}</View>
        <Input value={query} onChangeText={text => { reset(); setQuery(text); }}
          placeholder={mode === "produto" ? "Nome do produto" : mode === "lote" ? "Código do lote" : "Localização, ex.: A1"}
          onSubmitEditing={search} returnKeyType="search" autoCorrect={false} />
        <Button title="Pesquisar" onPress={search} loading={loading} />
        {mode === "produto" && <Text style={styles.hint}>A busca começa ao digitar pelo menos 2 letras.</Text>}
        <Text style={styles.hint}>{warehouse ? `Consulta no galpão ${warehouseLabel()}` : "Consulta em todos os depósitos da empresa"}</Text>
        {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      </View>
  );
  const listProps = { ListHeaderComponent: controls, contentContainerStyle: styles.listContent, keyboardShouldPersistTaps: "handled" as const };
  return <LinearGradient colors={["#0a0a1a", "#0d0d3b", "#1a0a4a", "#1a3a8a"]} style={styles.root}>
    <SafeAreaView style={styles.root} edges={["top", "left", "right"]}>
        {mode === "produto" ? <FlatList {...listProps} data={products} keyExtractor={item => String(item.id)}
          renderItem={({ item }) => <TouchableOpacity style={styles.card} onPress={() => openProduct(item)}>
            <Text style={styles.cardTitle}>{item.descricao}</Text><Text style={styles.text}>{item.identificacao} · {item.unidadeMedida}</Text>
            <Text style={styles.hint}>Ver lotes e galpões</Text>
          </TouchableOpacity>} ListEmptyComponent={searched && !loading && !error ? <Text style={styles.text}>Nenhum produto encontrado neste filtro.</Text> : null} />
        : <FlatList {...listProps} data={lots} keyExtractor={item => String(item.id)} renderItem={({ item }) => lotCard(item)}
          ListEmptyComponent={searched && !loading && !error ? <Text style={styles.text}>Nenhum lote encontrado neste filtro.</Text> : null} />}
      <Modal visible={warehouseModal} transparent animationType="slide" onRequestClose={() => setWarehouseModal(false)}>
        <View style={styles.overlay}><View style={styles.modal}>
          <View style={styles.modalHeader}><Text style={styles.cardTitle}>Selecionar galpão</Text><TouchableOpacity accessibilityLabel="Fechar seleção" onPress={() => setWarehouseModal(false)}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity></View>
          {warehouseLoading && <ActivityIndicator color="#9edaff" />}
          <TouchableOpacity style={styles.card} onPress={() => { reset(); setWarehouse(null); setWarehouseModal(false); }}><Text style={styles.cardTitle}>Todos os galpões {warehouse === null ? "✓" : ""}</Text></TouchableOpacity>
          <FlatList data={warehouses} keyExtractor={item => String(item.id)} renderItem={({ item }) =>
            <TouchableOpacity style={styles.card} onPress={() => { reset(); setWarehouse(item); setWarehouseModal(false); }}>
              <Text style={styles.cardTitle}>{item.descricao || item.identificacao || `Depósito ${item.id}`} {warehouse?.id === item.id ? "✓" : ""}</Text>
              {!!item.identificacao && <Text style={styles.text}>{item.identificacao}</Text>}
            </TouchableOpacity>} />
        </View></View>
      </Modal>
      <Modal visible={detailProduct !== null} transparent animationType="slide" onRequestClose={() => { detailGeneration.current++; setDetailProduct(null); }}>
        <View style={styles.overlay}><View style={styles.modal}>
          <View style={styles.modalHeader}><Text style={[styles.cardTitle, { flex: 1 }]}>{detailProduct?.descricao}</Text><TouchableOpacity accessibilityLabel="Fechar lotes" onPress={() => { detailGeneration.current++; setDetailProduct(null); }}><Ionicons name="close" size={24} color="#fff" /></TouchableOpacity></View>
          <Text style={styles.hint}>{warehouseLabel()}</Text>
          {detailLoading ? <ActivityIndicator color="#9edaff" /> : <ScrollView>{detailError ? <Text style={styles.error}>{detailError}</Text> : detailLots.length ? detailLots.map(lotCard) : <Text style={styles.text}>Nenhum lote com saldo neste filtro.</Text>}</ScrollView>}
        </View></View>
      </Modal>
    </SafeAreaView>
  </LinearGradient>;
}
const styles = StyleSheet.create({
  root: { flex: 1 }, controls: { gap: 6, marginBottom: 6 }, listContent: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 20 }, title: { color: "#e0f0ff", fontSize: 21, fontWeight: "800" },
  pageHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  signOut: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44, paddingHorizontal: 8 }, signOutText: { fontSize: 13, color: "#9edaff", fontWeight: "600" },
  selector: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: "#467cb5", borderRadius: 10, padding: 9 },
  tabs: { flexDirection: "row", gap: 7 }, tab: { flex: 1, minHeight: 44, justifyContent: "center", paddingVertical: 5, backgroundColor: "#17264a", borderRadius: 9, alignItems: "center" }, active: { backgroundColor: "#386ebd" }, tabText: { fontSize: 12, textAlign: "center", color: "#fff", fontWeight: "600" },
  card: { backgroundColor: "#142142", padding: 9, borderRadius: 10, borderWidth: 1, borderColor: "#355b84", marginVertical: 3, gap: 3 },
  cardTitle: { color: "#e0f0ff", fontWeight: "700", fontSize: 15 }, text: { color: "#b4d0eb", fontSize: 13 }, hint: { color: "#9ab5d7", fontSize: 12 }, warehouse: { color: "#9edaff", fontWeight: "600", fontSize: 13 }, balance: { color: "#8ef2b6", fontSize: 13, fontWeight: "700" },
  error: { color: "#ffacac", fontSize: 13 }, overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", padding: 12 }, modal: { backgroundColor: "#0d1630", borderRadius: 15, padding: 12, height: "80%", gap: 8 }, modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
});
