import { Alert } from "@/services/feedback";
import { setUserInOrder, removeUserFromOrder, sincOrder, importOmieOrders, getOrders, getSeparatedOrders, orderStatusLabel, OrderPeriod, SincOrder } from "@/services/Order";
import { getOrderAssignees, type OrderAssignee } from "@/services/Order";
import { canSupervise } from "@/services/operationalRoles";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { getUser } from "@/services/auth";
import { canOpenOrderConference } from "@/services/orderConference";
import { omieOrderPeriod, parseOrderPeriod } from "@/services/orderPeriod";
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
import { Button } from "../../../components/button";

const frozen = ["cancelado", "faturado", "conferido", "envio_faturamento", "pronto_faturar"];

export default function PedidosScreen() {
  const CACHE_KEY = "@pedidos_cache";
  const router = useRouter();
  const [separatedOnly, setSeparatedOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pedidos, setPedidos] = useState<SincOrder[]>([]);

  const [actor, setActor] = useState<Awaited<ReturnType<typeof getUser>>>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    getUser().then(async user => {
      const admin = canSupervise(user?.role);
      setIsAdmin(admin);
      setActor(user);
      if (admin) {
        try { setUsers((await getOrderAssignees()).filter(u => u.role === "PICKER")); }
        catch { setMessage("Não foi possível carregar os separadores."); }
      }
    }).catch(() => setMessage("Não foi possível carregar o usuário."));
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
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
    return () => { active = false; };
  }, []));
  const [separadores, setSeparadores] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<OrderAssignee[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [pedidoIdToSetUser, setPedidoIdToSetUser] = useState<string | null>(
    null,
  );
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [tempSelectedUser, setTempSelectedUser] = useState<OrderAssignee | null>(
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
    try { await updateList(filter, false); }
    catch { setMessage("Não foi possível consultar os pedidos salvos."); }
    finally { setLoading(false); }
  }

  async function handleSeparated() {
    if (loading) return;
    setLoading(true); setMessage("");
    try { await updateList({}, true); setSeparatedOnly(true); setStartDate(""); setEndDate(""); }
    catch { setMessage("Não foi possível carregar a lista de pedidos separados."); }
    finally { setLoading(false); }
  }

  async function handleSync() {
    if (!isAdmin || loading) return;
    let filter: OrderPeriod;
    try { filter = period(); }
    catch (e) { Alert.alert("Período inválido", (e as Error).message); return; }
    setLoading(true);
    setMessage("");
    try {
      const result = await sincOrder(filter);
      setMessage(`Sincronizados: ${result.created} novos e ${result.updated} atualizados.`);
      await updateList(filter);
    } catch (e: any) {
      setMessage(e?.response?.data?.message ?? "Não foi possível concluir a sincronização. Atualize a lista antes de tentar novamente.");
    } finally {
      setLoading(false);
    }
  }

  async function handleOmieImport() {
    if (!isAdmin || loading) return;
    let filter: Required<OrderPeriod>;
    try { filter = omieOrderPeriod(startDate, endDate); }
    catch (e) { Alert.alert("Período inválido", (e as Error).message); return; }
    setLoading(true); setMessage(""); setSeparatedOnly(false);
    try {
      const result = await importOmieOrders(filter);
      const pending = Object.keys(result.pendencias ?? {}).length;
      setMessage(`Omie: ${result.novos} novos e ${result.atualizados} atualizados.${pending ? ` ${pending} com pendências de cadastro.` : ""}`);
      await updateList(filter, false);
    } catch (e: any) {
      setMessage(e?.response?.data?.message ?? "Não foi possível importar do Omie. Confira a configuração da integração.");
    } finally { setLoading(false); }
  }

  async function openUserSelect(pedidoId: string) {
    if (!isAdmin || loading) return;
    setPedidoIdToSetUser(pedidoId);
    setModalVisible(true);
    if (users.length === 0) {
      setLoadingUsers(true);
      try {
        const result = await getOrderAssignees();
        setUsers(result.filter(u => u.role === "PICKER"));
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
        console.log("Separador salvo com sucesso.");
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
        <FlatList
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={<View style={styles.controls}>
          <Text style={styles.title}>{separatedOnly ? "Pedidos separados" : "Pedidos"}</Text>
          <Button title="Ver pedidos separados" onPress={handleSeparated} disabled={loading} />
          <Text style={styles.cardSub}>Origem dos pedidos: iApp ou Omie, conforme configuração do backend.</Text>
          <Text style={styles.cardSub}>Período de criação do pedido (opcional)</Text>
          <View style={styles.dateFields}>
            <TextInput accessibilityLabel="Data inicial" placeholder="De: DD/MM/AAAA"
              placeholderTextColor="#8bb4da" value={startDate} onChangeText={setStartDate}
              editable={!loading} maxLength={10} style={styles.dateInput} />
            <TextInput accessibilityLabel="Data final" placeholder="Até: DD/MM/AAAA"
              placeholderTextColor="#8bb4da" value={endDate} onChangeText={setEndDate}
              editable={!loading} maxLength={10} style={styles.dateInput} />
          </View>
          <Button title="Pesquisar pedidos salvos" onPress={() => handleSearch()} disabled={loading} />
          <Button title="Limpar período e atualizar lista" onPress={() => handleSearch(true)} disabled={loading} />
          {isAdmin && <Button
            title={startDate || endDate ? "Sincronizar período com iApp" : "Sincronizar todos com iApp"}
            onPress={handleSync} loading={loading} disabled={loading}
          />}
          {isAdmin && <Button title="Importar do Omie • fase 2" onPress={handleOmieImport} disabled={loading} />}
          {!!message && <Text accessibilityLiveRegion="polite" style={styles.cardSub}>{message}</Text>}
          {loading && (
            <ActivityIndicator color="#7ec8ff" style={{ marginTop: 14 }} />
          )}
            </View>}
            data={pedidos}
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
                    Cliente: {item.nomeCliente || "-"}
                  </Text>
                  <Text style={styles.cardSub}>
                    Status: {item.status || "-"}
                  </Text>
                  <Text style={styles.cardSub}>{orderStatusLabel(item.statusInterno)}</Text>
                  {item.itens.some(product => product.missingQuantity > 0) &&
                    <Text style={styles.cardSub}>Há itens faltantes — abra para ver as quantidades.</Text>}
                </TouchableOpacity>
                {canOpenOrderConference(item, actor) && <TouchableOpacity accessibilityRole="button" style={styles.userIdButton}
                  onPress={() => router.push({ pathname: "/conferencia/[id]", params: { id: item.id } })}>
                  <Text style={styles.userIdText}>Abrir conferência</Text>
                </TouchableOpacity>}
                {isAdmin && <TouchableOpacity
                  style={[
                    styles.userIdButton,
                    separadores[item.id] ? styles.userIdSelected : null,
                  ]}
                  disabled={frozen.includes(item.statusInterno ?? "") || loading}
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
                {isAdmin && !!item.userId && !frozen.includes(item.statusInterno ?? "") && <TouchableOpacity disabled={loading} onPress={() => handleUnassign(item.id)}>
                  <Text style={styles.cardSub}>Retirar separador e liberar reserva</Text>
                </TouchableOpacity>}
                {!isAdmin && <Text style={styles.cardSub}>{item.userId ? "Separador atribuído" : "Aguardando atribuição"}</Text>}
              </View>
            )}
            ListEmptyComponent={
              !loading && pedidos.length === 0 ? (
                <Text style={styles.empty}>{separatedOnly ? "Nenhum pedido separado." : "Nenhum pedido sincronizado."}</Text>
              ) : null
            }
          />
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
                    style={{ marginTop: 14 }}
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
    width: "92%",
    maxWidth: 360,
    alignItems: "center",
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#a8d8ff",
    marginBottom: 16,
  },
  userOption: {
    paddingVertical: 6,
    paddingHorizontal: 10,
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
    fontSize: 13,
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
    fontSize: 13,
  },
  gradient: { flex: 1 },
  container: { flex: 1 },
  controls: { gap: 6, marginBottom: 6 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 20 },
  dateFields: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dateInput: { flexGrow: 1, flexBasis: 128, minWidth: 0, minHeight: 44,
    fontSize: 14, color: "#fff", paddingHorizontal: 10, borderWidth: 1,
    borderColor: "#467cb5", borderRadius: 8 },
  card: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderRadius: 12,
    padding: 10,
    marginBottom: 7,
    borderWidth: 1,
    borderColor: "#1a3a8a",
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#a8d8ff",
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 13,
    color: "#e0f0ff",
    marginBottom: 2,
  },
  userIdButton: {
    marginTop: 4,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#1a3a8a",
    alignSelf: "flex-start",
  },
  userIdText: {
    fontSize: 13,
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
    fontSize: 17,
    fontWeight: "bold",
    color: "#7ec8ff",
    marginBottom: 6,
  },
  confirmSub: {
    fontSize: 13,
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
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#7ec8ff",
    alignItems: "center",
  },
  btnSaveText: {
    color: "#0a0a1a",
    fontWeight: "bold",
    fontSize: 13,
  },
  btnDelete: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#3a1a2a",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#ff6b6b",
  },
  btnDeleteText: {
    color: "#ff6b6b",
    fontWeight: "bold",
    fontSize: 13,
  },
  empty: {
    color: "#a8d8ff",
    textAlign: "center",
    marginTop: 14,
    fontSize: 13,
  },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#a8d8ff",
    letterSpacing: 0.4,
    textAlign: "center",
  },
});
