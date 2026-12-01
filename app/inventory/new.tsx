import { Action, displayDate, Field, InventoryScreen, inventoryError, isoDate, quantity, ui } from "@/components/inventory-ui";
import { getUser } from "@/services/auth";
import { CountRequest, lookupInventoryLot, LotLookup, saveInventoryCount } from "@/services/InventoryApi";
import { Deposito, getDepositos, getProdutosByDescription, Produto } from "@/services/StockApi";
import { isAxiosError } from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, Modal, Text, TouchableOpacity, View } from "react-native";

type Pending = { request: CountRequest; product: Produto; warehouse: Deposito };
function decimal(text: string, places: number, label: string): number {
  if (!new RegExp(`^\\d+(?:[.,]\\d{1,${places}})?$`).test(text.trim())) throw new Error(`${label}: informe um número positivo ou zero, com até ${places} casas decimais.`);
  const n = Number(text.trim().replace(",", "."));
  if (!Number.isFinite(n) || n > 999999999) throw new Error(`${label}: valor fora do limite.`);
  return n;
}
export default function NewInventoryCount() {
  const router = useRouter();
  const [query, setQuery] = useState(""), [products, setProducts] = useState<Produto[]>([]), [product, setProduct] = useState<Produto | null>(null);
  const [warehouses, setWarehouses] = useState<Deposito[]>([]), [warehouse, setWarehouse] = useState<Deposito | null>(null), [selectingWarehouse, setSelectingWarehouse] = useState(false);
  const [lot, setLot] = useState(""), [amount, setAmount] = useState(""), [location, setLocation] = useState("");
  const [description, setDescription] = useState(""), [fabrication, setFabrication] = useState(""), [expiry, setExpiry] = useState("");
  const [invoice, setInvoice] = useState(""), [observations, setObservations] = useState(""), [cost, setCost] = useState("");
  const [lookup, setLookup] = useState<LotLookup | null>(null), [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState(""), [warehouseError, setWarehouseError] = useState("");
  const [searching, setSearching] = useState(false), [checking, setChecking] = useState(false), [saving, setSaving] = useState(false), [initializing, setInitializing] = useState(true);
  const [searched, setSearched] = useState(false), [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const generation = useRef(0), lookupGeneration = useRef(0), alive = useRef(true), busy = useRef(false), storageKey = useRef(""), storageReady = useRef(false);
  const locked = saving || pending !== null || initializing;

  async function loadWarehouses() {
    setLoadingWarehouses(true); setWarehouseError("");
    try { const result = await getDepositos(); if (alive.current) setWarehouses(result); }
    catch (e) { if (alive.current) setWarehouseError(inventoryError(e)); }
    finally { if (alive.current) setLoadingWarehouses(false); }
  }
  useEffect(() => {
    alive.current = true;
    void loadWarehouses();
    (async () => {
      try {
        const user = await getUser(); if (!user?.id) throw new Error("Usuário não autenticado.");
        storageKey.current = `inventory-pending-v1:${user.id}`;
        const raw = await AsyncStorage.getItem(storageKey.current);
        if (raw && alive.current) {
          const saved = JSON.parse(raw) as Pending;
          if (!saved.request?.clientRequestId || !saved.product?.id || !saved.warehouse?.id) throw new Error("Tentativa de contagem inválida. Consulte o histórico antes de iniciar outra.");
          setPending(saved); setProduct(saved.product); setQuery(saved.product.descricao); setWarehouse(saved.warehouse);
          const r = saved.request; setLot(r.lot); setAmount(String(r.countedQuantity)); setLocation(r.location ?? "");
          setDescription(r.lotDescription ?? ""); setFabrication(displayDate(r.fabricationDate)); setExpiry(displayDate(r.expiryDate));
          setInvoice(r.invoice ?? ""); setObservations(r.observations ?? ""); setCost(r.unitCost == null ? "" : String(r.unitCost));
        }
        storageReady.current = true;
      } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : inventoryError(e)); }
      finally { if (alive.current) setInitializing(false); }
    })();
    return () => { alive.current = false; generation.current++; lookupGeneration.current++; };
  }, []);
  function resetLookup() { lookupGeneration.current++; setChecking(false); setLookup(null); setError(""); }
  async function search() {
    if (locked || query.trim().length < 2) { setError("Digite ao menos dois caracteres do nome do produto."); return; }
    const run = ++generation.current; setSearching(true); setError(""); setSearched(false); setProducts([]);
    try { const result = await getProdutosByDescription(query.trim()); if (run === generation.current) { setProducts(result); setSearched(true); } }
    catch (e) { if (run === generation.current) setError(inventoryError(e)); }
    finally { if (run === generation.current) setSearching(false); }
  }
  async function checkLot() {
    if (!product || !warehouse || !lot.trim()) { setError("Selecione produto e galpão e informe o código do lote."); return; }
    const run = ++lookupGeneration.current; setChecking(true); setError(""); setLookup(null);
    try {
      const result = await lookupInventoryLot(product.id, lot.trim(), warehouse.id);
      if (run !== lookupGeneration.current) return;
      setLookup(result);
      if (result.lot) {
        setLocation(old => old || result.lot?.location || "");
        setFabrication(old => old || displayDate(result.lot?.fabricationDate)); setExpiry(old => old || displayDate(result.lot?.expiryDate));
      }
    } catch (e) { if (run === lookupGeneration.current) setError(inventoryError(e)); }
    finally { if (run === lookupGeneration.current) setChecking(false); }
  }
  async function save() {
    if (busy.current || initializing || !storageReady.current) return;
    busy.current = true; setSaving(true); setError("");
    let attempt = pending;
    try {
      if (!attempt) {
        if (!product || !warehouse || !lookup) throw new Error("Selecione o produto e o galpão e consulte o lote antes de salvar.");
        const countedQuantity = decimal(amount, 3, "Quantidade contada");
        const unitCost = cost.trim() ? decimal(cost, 6, "Custo unitário") : null;
        if (!lookup.found && unitCost === null) throw new Error("Informe o custo unitário para o novo lote (zero é permitido).");
        const fabricationDate = isoDate(fabrication), expiryDate = isoDate(expiry);
        if (fabricationDate && expiryDate && expiryDate < fabricationDate) throw new Error("A validade deve ser igual ou posterior à fabricação.");
        const request: CountRequest = {
          clientRequestId: `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
          productId: product.id, warehouseId: warehouse.id, lot: lot.trim(), countedQuantity,
          location: location.trim() || null, lotDescription: description.trim() || null, fabricationDate, expiryDate,
          invoice: invoice.trim() || null, observations: observations.trim() || null, unitCost,
        };
        attempt = { request, product, warehouse };
        await AsyncStorage.setItem(storageKey.current, JSON.stringify(attempt));
        setPending(attempt);
      }
      const saved = await saveInventoryCount(attempt.request);
      await AsyncStorage.removeItem(storageKey.current);
      if (alive.current) router.replace({ pathname: "/inventory/[id]", params: { id: saved.id } });
    } catch (e: any) {
      // A validation response guarantees no count was saved; allow correction with a fresh key.
      if (e?.response?.status === 400 && attempt) {
        await AsyncStorage.removeItem(storageKey.current).catch(() => undefined); setPending(null);
      }
      if (alive.current) setError(e?.response ? inventoryError(e) : e instanceof Error && !isAxiosError(e) ? e.message : inventoryError(e));
    } finally { busy.current = false; if (alive.current) setSaving(false); }
  }
  return <InventoryScreen title="Nova contagem">
    <Text style={ui.text}>Pesquise pelo nome do produto. O vínculo com o iApp será preenchido automaticamente.</Text>
    {!initializing && !storageReady.current && <Text style={ui.error}>Não foi possível recuperar as tentativas salvas. Reabra esta tela ou consulte o histórico antes de iniciar outra contagem.</Text>}
    {!!pending && <View style={ui.card}><Text style={ui.badge}>Tentativa salva neste aparelho</Text><Text style={ui.text}>Confirme o salvamento abaixo. Repetir esta tentativa não cria outra contagem.</Text><Action secondary title="Consultar histórico" onPress={() => router.push("/inventory")} /></View>}
    <Field label="Nome do produto *" value={query} editable={!locked} autoCorrect={false} returnKeyType="search" onSubmitEditing={search}
      onChangeText={text => { generation.current++; setSearching(false); setQuery(text); setProduct(null); setProducts([]); setSearched(false); resetLookup(); }} />
    <Action secondary title="Pesquisar produto" busy={searching} disabled={locked} onPress={search} />
    {products.map(p => <TouchableOpacity disabled={locked} key={p.id} style={ui.card} onPress={() => { generation.current++; setProduct(p); setQuery(p.descricao); setProducts([]); setSearching(false); setSearched(false); resetLookup(); }}>
      <Text style={ui.product}>{p.descricao}</Text><Text style={ui.hint}>Código {p.identificacao} · {p.unidadeMedida}</Text>
    </TouchableOpacity>)}
    {searched && !searching && !products.length && !product && <Text style={ui.hint}>Nenhum produto encontrado. Tente outro nome.</Text>}
    {product && <View style={ui.card}><Text style={ui.badge}>Produto selecionado</Text><Text style={ui.product}>{product.descricao}</Text><Text style={ui.hint}>Código {product.identificacao} · Unidade {product.unidadeMedida}</Text></View>}
    <Text style={ui.label}>Galpão / depósito *</Text>
    <Action secondary title={warehouse?.descricao || warehouse?.identificacao || "Selecionar galpão"} disabled={locked} busy={loadingWarehouses} onPress={() => setSelectingWarehouse(true)} />
    {!!warehouseError && <><Text style={ui.error}>{warehouseError}</Text><Action secondary title="Carregar galpões novamente" onPress={loadWarehouses} busy={loadingWarehouses} /></>}
    <Field label="Código do lote *" value={lot} editable={!locked} maxLength={100} onChangeText={text => { setLot(text); resetLookup(); }} autoCorrect={false} />
    <Action secondary title="Conferir lote no iApp" busy={checking} disabled={locked || !product || !warehouse || !lot.trim()} onPress={checkLot} />
    {lookup && <View style={ui.card}><Text style={ui.badge}>{lookup.found ? "Lote existente • registrar contagem" : "Lote não encontrado • novo cadastro"}</Text>
      {lookup.lot ? <><Text style={ui.text}>Saldo total no iApp: {quantity(lookup.lot.balance)} {product?.unidadeMedida}</Text><Text style={ui.hint}>As reservas continuam incluídas no estoque físico. O saldo disponível para separar não é usado nesta comparação.</Text></> : <Text style={ui.text}>Primeiro salve a contagem. O envio do novo lote ao iApp será confirmado na próxima tela.</Text>}
    </View>}
    <Field label={`Quantidade física contada *${product?.unidadeMedida ? ` (${product.unidadeMedida})` : ""}`} value={amount} editable={!locked} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Ex.: 25,500" />
    {lookup?.lot && /^\d+(?:[.,]\d{1,3})?$/.test(amount) && <Text style={ui.text}>Diferença: {quantity(Number(amount.replace(",", ".")) - lookup.lot.balance)} {product?.unidadeMedida}</Text>}
    <Field label="Localização" value={location} editable={!locked} maxLength={255} onChangeText={setLocation} placeholder="Ex.: Rua A, prateleira 02" />
    <Field label="Descrição do lote" value={description} editable={!locked} maxLength={255} onChangeText={setDescription} placeholder={product?.descricao || "Opcional; usa o nome do produto"} />
    <Field label="Fabricação (DD/MM/AAAA)" value={fabrication} editable={!locked} maxLength={10} onChangeText={setFabrication} keyboardType="numbers-and-punctuation" placeholder="Opcional" />
    <Field label="Validade (DD/MM/AAAA)" value={expiry} editable={!locked} maxLength={10} onChangeText={setExpiry} keyboardType="numbers-and-punctuation" placeholder="Opcional" />
    <Field label={`Custo unitário (R$)${lookup && !lookup.found ? " *" : ""}`} value={cost} editable={!locked} onChangeText={setCost} keyboardType="decimal-pad" placeholder="Ex.: 12,50" />
    <Field label="Nota fiscal" value={invoice} editable={!locked} maxLength={100} onChangeText={setInvoice} />
    <Field label="Observações" value={observations} editable={!locked} maxLength={2000} multiline onChangeText={setObservations} />
    {!!error && <Text accessibilityLiveRegion="polite" style={ui.error}>{error}</Text>}
    <Text style={ui.hint}>A contagem registra automaticamente seu usuário, a data e a hora. Salvar não altera o saldo no iApp.</Text>
    <Action title={pending ? "Confirmar salvamento da mesma contagem" : "Salvar contagem"} onPress={save} busy={saving} disabled={initializing || !storageReady.current || (!pending && !lookup)} />
    <Modal visible={selectingWarehouse} transparent animationType="slide" onRequestClose={() => setSelectingWarehouse(false)}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#0009" }}><View style={{ backgroundColor: "#101c3a", padding: 20, height: "75%", gap: 14 }}>
        <Text style={ui.product}>Selecione um galpão</Text><Action secondary title="Fechar" onPress={() => setSelectingWarehouse(false)} />
        <FlatList data={warehouses} keyExtractor={w => String(w.id)} ListEmptyComponent={<Text style={ui.text}>Nenhum galpão disponível. Atualize a lista.</Text>}
          renderItem={({ item }) => <TouchableOpacity style={[ui.card, { marginBottom: 9 }]} onPress={() => { setWarehouse(item); setSelectingWarehouse(false); resetLookup(); }}><Text style={ui.product}>{item.descricao || item.identificacao}</Text></TouchableOpacity>} />
      </View></View>
    </Modal>
  </InventoryScreen>;
}
