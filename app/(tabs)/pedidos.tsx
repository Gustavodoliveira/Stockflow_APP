import { Alert } from "@/services/feedback";
import { inConference, setUserInOrder, removeUserFromOrder, syncOmieOrders, OmieSync, getOrders, getSeparatedOrders, orderStatusLabel, OrderPeriod, SincOrder } from "@/services/Order";
import { getAllUsers, UserListItem } from "@/services/UserApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { getUser } from "@/services/auth";
import { parseOrderPeriod } from "@/services/orderPeriod";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  TextInput,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../../components/button";

export default function PedidosScreen() {
  const CACHE_KEY = "@pedidos_cache";
  const router = useRouter();
  const [separatedOnly, setSeparatedOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pedidos, setPedidos] = useState<SincOrder[]>([]);

  const visibleOrders = separatedOnly ? pedidos : pedidos.filter(order => !inConference(order));
  const [pending, setPending] = useState<OmieSync["pendencias"]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showPending, setShowPending] = useState(false);
  const omieRequest = React.useRef<AbortController | null>(null);
  const [canViewOmie, setCanViewOmie] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    getUser().then(async user => {
      const admin = user?.role === "ADMIN";
      setIsAdmin(admin);
      setCanViewOmie(admin || user?.role === "SUPERVISOR");
      if (admin) {
        try { setUsers((await getAllUsers()).filter(u => u.enabled && u.role === "PICKER")); }
        catch { setMessage("Não foi possível carregar os separadores."); }
      }
    }).catch(() => setMessage("Não foi possível carregar o usuário."));
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    setPending([]);
    setShowPending(false);
    setFiltersOpen(false);
    setSeparatedOnly(false);
    setStartDate("");
    setEndDate("");
    setMessage("");
    setLoading(true);
    getOrders().then(async list => {
      if (!active) return;
      setPedidos(list);
      initSeparadores(list);
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list));
    }).catch(() => {
      if (active) setMessage("Não foi possível carregar os pedidos. Tente atualizar novamente.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; omieRequest.current?.abort(); };
  }, []));
  const [separadores, setSeparadores] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [pedidoIdToSetUser, setPedidoIdToSetUser] = useState<string | null>(
    null,
  );
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [tempSelectedUser, setTempSelectedUser] = useState<UserListItem | null>(
    null,
  );

  function initSeparadores(list: SincOrder[]) {
    const map: Record<string, string> = {};
    list.forEach((p) => {
      if (p.userId) map[p.id] = p.userId;
    });
    setSeparadores(map);
  }

  function period(): OrderPeriod {
    return parseOrderPeriod(startDate, endDate);
  }

  async function updateList(filter: OrderPeriod, check = separatedOnly) {
    const result = check ? await getSeparatedOrders() : await getOrders(filter);
    setPedidos(result);
    initSeparadores(result);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(result));
  }

  async function handleSearch(clear = false) {
    if (loading) return;
    let filter: OrderPeriod;
    try { filter = clear ? {} : period(); }
    catch (e) { Alert.alert("Período inválido", (e as Error).message); return; }
    if (clear) { setStartDate(""); setEndDate(""); }
    setLoading(true);
    setMessage("");
    setSeparatedOnly(false);
    try { await updateList(filter, false); setFiltersOpen(false); setShowPending(false); }
    catch { setMessage("Não foi possível consultar os pedidos salvos."); }
    finally { setLoading(false); }
  }

  async function handleSeparated() {
    if (loading) return;
    setLoading(true); setMessage("");
    try { await updateList({}, true); setSeparatedOnly(true); setFiltersOpen(false); setShowPending(false); setStartDate(""); setEndDate(""); }
    catch { setMessage("Não foi possível carregar a lista de pedidos separados."); }
    finally { setLoading(false); }
  }

  async function loadOmieOrders() {
    if (!canViewOmie || loading) return;
    const request = new AbortController();
    omieRequest.current = request;
    setLoading(true);
    setMessage("");
    try {
      const result = await syncOmieOrders(request.signal);
      if (request.signal.aborted) return;
      setPending(result.pendencias);
      setShowPending(result.pendencias.length > 0 && !result.novos && !result.atualizados);
      setFiltersOpen(false);
      setSeparatedOnly(false);
      setStartDate("");
      setEndDate("");
      const summary = `Omie · ${result.novos} novos · ${result.atualizados} atualizados`;
      try {
        const list = await getOrders();
        if (request.signal.aborted) return;
        setPedidos(list);
        initSeparadores(list);
        setMessage(summary);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list));
      } catch {
        if (!request.signal.aborted) setMessage(summary + ". Atualize a lista de pedidos salvos.");
      }
    } catch (e: any) {
      if (!request.signal.aborted) {
        setMessage(e?.response?.data?.message ?? "Não foi possível confirmar a sincronização. Confira os pedidos salvos.");
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }

  async function openUserSelect(pedidoId: string) {
    if (!isAdmin || loading) return;
    setPedidoIdToSetUser(pedidoId);
    setModalVisible(true);
    if (users.length === 0) {
      setLoadingUsers(true);
      try {
        const result = await getAllUsers();
        setUsers(result.filter(u => u.enabled && u.role === "PICKER"));
      } catch {}
      setLoadingUsers(false);
    }
  }

  function handleUserSelect(userId: string) {
    const user = users.find((u) => u.id === userId) ?? null;
    setTempSelectedUser(user);
    setModalVisible(false);
    setConfirmModalVisible(true);
  }

  async function handleConfirmSave() {
    if (loading) return;
    if (isAdmin && tempSelectedUser && pedidoIdToSetUser) {
      console.log(
        "Salvando separador — orderId:",
        pedidoIdToSetUser,
        "| userId:",
        tempSelectedUser.id,
      );
      setLoading(true);
      try {
        const assigned = await setUserInOrder(pedidoIdToSetUser, tempSelectedUser.id);
        setSeparadores((prev) => ({
          ...prev,
          [pedidoIdToSetUser]: tempSelectedUser.id,
        }));
        // Atualiza pedidos em memória e cache para persistir o separador
        const updatedPedidos = pedidos.map((p) =>
          p.id === pedidoIdToSetUser
            ? { ...p, ...assigned }
            : p,
        );
        setPedidos(updatedPedidos);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(updatedPedidos));
        setMessage(assigned.statusInterno === "aguardando_vinculo"
          ? "Separador salvo. Há produtos sem correspondência única no iApp."
          : "Separador salvo. Reservas calculadas por validade (FEFO).");
      } catch (e: any) {
        Alert.alert("Não foi possível reservar", e?.response?.data?.message ?? "Verifique o saldo e tente novamente.");
      } finally { setLoading(false); }
    }
    setTempSelectedUser(null);
    setConfirmModalVisible(false);
  }

  function handleUnassign(orderId: string) {
    Alert.alert("Retirar separador?", "As quantidades reservadas serão liberadas para outros pedidos.", [
      { text: "Voltar", style: "cancel" },
      { text: "Retirar e liberar", style: "destructive", onPress: async () => {
        setLoading(true);
        try { await removeUserFromOrder(orderId); await updateList(period()); }
        catch { Alert.alert("Erro", "Não foi possível liberar a reserva."); }
        finally { setLoading(false); }
      } },
    ]);
  }

  function handleConfirmDelete() {
    if (loading) return;
    setTempSelectedUser(null);
    setConfirmModalVisible(false);
  }

  function getUserNameById(userId: string | null) {
    if (!userId) return "-";
    const user = users.find((u) => u.id === userId);
    return user ? user.name : userId;
  }

  return (
    <LinearGradient
      colors={["#0a0a1a", "#0d0d3b", "#1a0a4a", "#2d0a6e", "#1a3a8a"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.gradient}
    >
      <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <Text style={styles.title}>Pedidos</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: filtersOpen }}
            onPress={() => setFiltersOpen(open => !open)} disabled={loading}>
            <Text style={styles.link}>{filtersOpen ? "Fechar filtros" : "Filtros"}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.content}>
          {canViewOmie && (
            <Button title="Sincronizar com Omie" icon="sync-outline" style={styles.sync}
              onPress={loadOmieOrders} disabled={loading} />
          )}
          {filtersOpen && (
            <View style={styles.filters}>
              <Text style={styles.cardSub}>Filtrar pedidos salvos por data de criação</Text>
              <View style={{ flexDirection: "row", gap: 8, marginVertical: 10 }}>
                <TextInput accessibilityLabel="Data inicial" placeholder="De: DD/MM/AAAA"
                  placeholderTextColor="#8bb4da" value={startDate} onChangeText={setStartDate}
                  editable={!loading} maxLength={10} style={{ flex: 1, color: "#fff", padding: 10, borderWidth: 1, borderColor: "#467cb5", borderRadius: 8 }} />
                <TextInput accessibilityLabel="Data final" placeholder="Até: DD/MM/AAAA"
                  placeholderTextColor="#8bb4da" value={endDate} onChangeText={setEndDate}
                  editable={!loading} maxLength={10} style={{ flex: 1, color: "#fff", padding: 10, borderWidth: 1, borderColor: "#467cb5", borderRadius: 8 }} />
              </View>
              <View style={styles.actions}>
                <TouchableOpacity disabled={loading} onPress={() => handleSearch(true)}><Text style={styles.link}>Limpar</Text></TouchableOpacity>
                <TouchableOpacity disabled={loading} onPress={handleSeparated}><Text style={styles.link}>Só separados</Text></TouchableOpacity>
                <TouchableOpacity disabled={loading} onPress={() => handleSearch()}><Text style={styles.link}>Aplicar</Text></TouchableOpacity>
              </View>
            </View>
          )}
          {!!message && <Text accessibilityLiveRegion="polite" style={styles.cardSub}>{message}</Text>}
          {loading && showPending && <ActivityIndicator color="#7ec8ff" />}
          <View style={styles.actions}>
            <Text style={styles.cardSub}>{showPending ? "Pendências do Omie" : separatedOnly ? "Separados" : "Salvos"} ({showPending ? pending.length : visibleOrders.length})</Text>
            {pending.length > 0 && <TouchableOpacity disabled={loading} onPress={() => setShowPending(value => !value)}>
              <Text style={styles.link}>{showPending ? "Ver salvos" : `Pendências (${pending.length})`}</Text>
            </TouchableOpacity>}
          </View>
          {showPending ? (
            <>
              <FlatList
                data={pending}
                keyExtractor={item => item.pedido.id}
                style={styles.list}
                renderItem={({ item: { pedido: item, motivo } }) => (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Pedido {item.numero || item.id}</Text>
                    <Text style={styles.warning}>{motivo}</Text>
                    <Text style={styles.cardSub}>Código do cliente: {item.cliente}</Text>
                    {!!item.previsao && <Text style={styles.cardSub}>Previsão: {item.previsao}</Text>}
                    {item.itens.map((line, index) => (
                      <Text key={index} style={styles.cardSub}>
                        {line.quantidade} {line.unidade} · {line.descricao || "Produto"} · {line.codigo}
                      </Text>
                    ))}
                  </View>
                )}
              />
            </>
          ) : (
              <>
              <FlatList
                data={visibleOrders}
                refreshing={loading}
                onRefresh={() => separatedOnly ? handleSeparated() : handleSearch()}
                keyExtractor={(item) => String(item.id)}
                style={styles.list}
                renderItem={({ item }) => (
                  <View style={styles.card}>
                    <TouchableOpacity
                      onPress={() => router.push(`/pedido/${item.id}`)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.cardTitle}>
                        Pedido: {item.numeroPedido}
                      </Text>
                      <Text style={styles.cardSub}>
                        Cliente: {item.nomeCliente || item.cliente}
                      </Text>
                      <Text style={styles.cardSub}>
                        Status: {item.status || "-"}
                      </Text>
                      <Text style={styles.cardSub}>{orderStatusLabel(item.statusInterno)}</Text>
                      {item.userId && !inConference(item) && item.itens.some(product => product.produto != null && product.reservedQuantity < product.qtde) &&
                        <Text style={styles.cardSub}>Estoque insuficiente para reservar todos os itens.</Text>}
                    </TouchableOpacity>
                    {isAdmin && !inConference(item) && <TouchableOpacity
                      style={[
                        styles.userIdButton,
                        separadores[item.id] ? styles.userIdSelected : null,
                      ]}
                      disabled={["cancelado", "faturado", "conferido", "envio_faturamento", "pronto_faturar"].includes(item.statusInterno ?? "") || loading}
                      onPress={() => openUserSelect(item.id)}
                    >
                      <Text
                        style={[
                          styles.userIdText,
                          separadores[item.id] ? styles.userIdTextSelected : null,
                        ]}
                      >
                        {separadores[item.id]
                          ? `Separador: ${getUserNameById(separadores[item.id])}`
                          : "Selecionar Separador"}
                      </Text>
                    </TouchableOpacity>}
                    {isAdmin && !inConference(item) && !!item.userId && !["cancelado", "faturado", "conferido", "envio_faturamento", "pronto_faturar"].includes(item.statusInterno ?? "") && <TouchableOpacity disabled={loading} onPress={() => handleUnassign(item.id)}>
                      <Text style={styles.cardSub}>Retirar separador e liberar reserva</Text>
                    </TouchableOpacity>}
                    {!isAdmin && <Text style={styles.cardSub}>{item.userId ? "Separador atribuído" : "Aguardando atribuição"}</Text>}
                  </View>
                )}
                ListEmptyComponent={
                  !loading && visibleOrders.length === 0 ? (
                    <Text style={styles.empty}>{separatedOnly ? "Nenhum pedido separado." : "Nenhum pedido em aberto."}</Text>
                  ) : undefined
                }
              />
              </>
          )}
          <Modal
            visible={modalVisible}
            transparent
            animationType="slide"
            onRequestClose={() => setModalVisible(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalContainer}>
                <Text style={styles.modalTitle}>Selecione um usuário</Text>
                {loadingUsers ? (
                  <ActivityIndicator
                    color="#7ec8ff"
                    style={{ marginTop: 24 }}
                  />
                ) : (
                  <ScrollView style={{ maxHeight: 300 }}>
                    {users.map((user) => (
                      <TouchableOpacity
                        key={user.id}
                        style={[
                          styles.userOption,
                          pedidoIdToSetUser &&
                            separadores[pedidoIdToSetUser] === user.id &&
                            styles.userOptionSelected,
                        ]}
                        onPress={() => handleUserSelect(user.id)}
                      >
                        <Text
                          style={[
                            styles.userOptionText,
                            pedidoIdToSetUser &&
                              separadores[pedidoIdToSetUser] === user.id &&
                              styles.userOptionTextSelected,
                          ]}
                        >
                          {user.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
                <TouchableOpacity
                  style={styles.closeModalButton}
                  onPress={() => setModalVisible(false)}
                >
                  <Text style={styles.closeModalText}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          <Modal
            visible={confirmModalVisible}
            transparent
            animationType="fade"
            onRequestClose={handleConfirmDelete}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalContainer}>
                <Text style={styles.modalTitle}>Confirmar Separador</Text>
                <Text style={styles.confirmText}>
                  {tempSelectedUser?.name ?? "-"}
                </Text>
                <Text style={styles.confirmSub}>
                  Deseja salvar este separador para o pedido?
                </Text>
                <View style={styles.confirmButtons}>
                  <TouchableOpacity
                    style={styles.btnDelete}
                    onPress={handleConfirmDelete}
                  >
                    <Text style={styles.btnDeleteText}>Excluir</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.btnSave}
                    onPress={handleConfirmSave} disabled={loading}
                  >
                    <Text style={styles.btnSaveText}>{loading ? "Reservando..." : "Salvar e reservar"}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </Modal>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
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
  userOptionSelected: {
    backgroundColor: "#7ec8ff",
  },
  userOptionText: {
    color: "#e0f0ff",
    fontSize: 16,
  },
  userOptionTextSelected: {
    color: "#0a0a1a",
    fontWeight: "bold",
  },
  closeModalButton: {
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 24,
    borderRadius: 8,
    backgroundColor: "#a8d8ff",
  },
  closeModalText: {
    color: "#0a0a1a",
    fontWeight: "bold",
    fontSize: 16,
  },
  gradient: { flex: 1 },
  container: { flex: 1 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16 },
  sync: { alignSelf: "stretch", marginHorizontal: 16, marginBottom: 10 },
  link: { color: "#8bd5ff", fontWeight: "600", paddingVertical: 10 },
  warning: { color: "#ffcc80", marginVertical: 6 },
  filters: { width: "100%", paddingHorizontal: 16 },
  actions: { width: "100%", paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
  },
  list: {
    width: "100%",
    marginTop: 16,
    paddingHorizontal: 16,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#1a3a8a",
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#a8d8ff",
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 14,
    color: "#e0f0ff",
    marginBottom: 2,
  },
  userIdButton: {
    marginTop: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#1a3a8a",
    alignSelf: "flex-start",
  },
  userIdText: {
    color: "#7ec8ff",
    fontWeight: "bold",
  },
  userIdSelected: {
    backgroundColor: "transparent",
    borderColor: "#7ec8ff",
  },
  userIdTextSelected: {
    color: "#7ec8ff",
  },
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
  confirmButtons: {
    flexDirection: "row",
    gap: 12,
  },
  btnSave: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#7ec8ff",
    alignItems: "center",
  },
  btnSaveText: {
    color: "#0a0a1a",
    fontWeight: "bold",
    fontSize: 16,
  },
  btnDelete: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#3a1a2a",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ff6b6b",
  },
  btnDeleteText: {
    color: "#ff6b6b",
    fontWeight: "bold",
    fontSize: 16,
  },
  empty: {
    color: "#a8d8ff",
    textAlign: "center",
    marginTop: 24,
    fontSize: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#a8d8ff",
    letterSpacing: 2,
    textAlign: "center",
  },
});
