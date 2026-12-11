import { canSupervise } from "@/services/operationalRoles";
import { Action, displayDate, Field, InventoryScreen, inventoryError, inventoryLabels, moment, quantity, ui } from "@/components/inventory-ui";
import { getUser } from "@/services/auth";
import { getInventoryCount, InventoryCount, reconcileInventoryLot, registerInventoryLot } from "@/services/InventoryApi";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";

export default function InventoryCountDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [record, setRecord] = useState<InventoryCount | null>(null), [role, setRole] = useState("");
  const [error, setError] = useState(""), [loading, setLoading] = useState(false), [working, setWorking] = useState(false);
  const [confirming, setConfirming] = useState(false), [reconciling, setReconciling] = useState(false);
  const [applied, setApplied] = useState(true), [externalId, setExternalId] = useState(""), [evidence, setEvidence] = useState("");
  const generation = useRef(0), busy = useRef(false);
  const load = useCallback(async () => {
    if (!id) return;
    const run = ++generation.current; setLoading(true); setError("");
    const [result, user] = await Promise.allSettled([getInventoryCount(id), getUser()]);
    if (run !== generation.current) return;
    if (result.status === "fulfilled") setRecord(result.value); else setError(inventoryError(result.reason));
    if (user.status === "fulfilled") setRole(user.value?.role.replace(/^ROLE_/, "") ?? ""); else setRole("");
    setLoading(false);
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); return () => { generation.current++; }; }, [load]));
  async function register() {
    if (busy.current || !record) return;
    busy.current = true; setWorking(true); setError(""); setConfirming(false);
    try { setRecord(await registerInventoryLot(record.id)); }
    catch (e) {
      setError(inventoryError(e));
      try { setRecord(await getInventoryCount(record.id)); } catch { /* Keep last known state; never repeat POST automatically. */ }
    } finally { busy.current = false; setWorking(false); }
  }
  async function reconcile() {
    if (busy.current || !record) return;
    const parsedId = Number(externalId);
    if (!evidence.trim() || (applied && (!Number.isSafeInteger(parsedId) || parsedId <= 0))) { setError("Informe a evidência e, se aplicado, o ID do lote no iApp."); return; }
    busy.current = true; setWorking(true); setError("");
    try { setRecord(await reconcileInventoryLot(record.id, applied, applied ? parsedId : null, evidence.trim())); setReconciling(false); }
    catch (e) { setError(inventoryError(e)); }
    finally { busy.current = false; setWorking(false); }
  }
  const canRegister = ["ADMIN", "SUPERVISOR", "PRODUCTION"].includes(role);
  const uncertain = record?.state === "SENDING" || record?.state === "UNCERTAIN";
  return <InventoryScreen title="Detalhes da contagem">
    <Action secondary title="Atualizar situação" onPress={load} busy={loading} disabled={working} />
    {!!error && <Text accessibilityLiveRegion="polite" style={ui.error}>{error}</Text>}
    {record && <>
      <View style={ui.card}><Text style={ui.product}>{record.productName}</Text><Text style={ui.badge}>{inventoryLabels[record.state]}</Text>
        <Text style={ui.text}>Lote: {record.lot}</Text><Text style={ui.text}>Galpão: {record.warehouseName}</Text>
        <Text style={ui.text}>Localização: {record.location || "Não informada"}</Text>
        {record.externalLotId != null && <Text style={ui.hint}>ID do lote no iApp: {record.externalLotId}</Text>}
      </View>
      <View style={ui.card}><Text style={ui.label}>Resultado da contagem</Text>
        <Text style={ui.text}>Quantidade física: {quantity(record.countedQuantity)} {record.unit}</Text>
        <Text style={ui.text}>Saldo total no momento da contagem: {quantity(record.systemQuantity)} {record.unit}</Text>
        <Text style={ui.text}>Diferença: {quantity(record.difference)} {record.unit}</Text>
        <Text style={ui.hint}>A comparação usa o saldo total do iApp, incluindo as reservas. Esta é uma fotografia do momento em que a contagem foi salva.</Text>
        {!record.newLot && <Text style={ui.success}>Contagem salva. Nenhum ajuste automático foi realizado no lote existente.</Text>}
      </View>
      <View style={ui.card}><Text style={ui.label}>Dados do lote informado</Text>
        <Text style={ui.text}>Descrição: {record.lotDescription || record.productName}</Text>
        <Text style={ui.text}>Fabricação: {displayDate(record.fabricationDate) || "Não informada"}</Text>
        <Text style={ui.text}>Validade: {displayDate(record.expiryDate) || "Não informada"}</Text>
        <Text style={ui.text}>Custo unitário: {record.unitCost == null ? "Não informado" : `R$ ${quantity(record.unitCost)}`}</Text>
        <Text style={ui.text}>NF: {record.invoice || "Não informada"}</Text>
        <Text style={ui.text}>Observações: {record.observations || "Não informadas"}</Text>
      </View>
      <View style={ui.card}><Text style={ui.label}>Responsáveis e horários</Text>
        <Text style={ui.text}>Contagem salva por: {record.createdByName}</Text><Text style={ui.text}>Em: {moment(record.createdAt)}</Text>
        {!!record.submittedAt && <><View style={ui.divider} /><Text style={ui.text}>Cadastro enviado por: {record.registeredByName}</Text><Text style={ui.text}>Em: {moment(record.submittedAt)}</Text></>}
        {!!record.registeredAt && <Text style={ui.success}>Cadastro confirmado no iApp: {moment(record.registeredAt)}</Text>}
        {!!record.reconciledAt && <><View style={ui.divider} /><Text style={ui.text}>Conferência por: {record.reconciledByName}</Text><Text style={ui.text}>Em: {moment(record.reconciledAt)}</Text><Text style={ui.text}>Evidência: {record.reconciliationEvidence}</Text></>}
        <Text style={ui.hint}>Horários de São Paulo · Registro {record.id}</Text>
      </View>
      {record.state === "REGISTERED" && <Text style={ui.success}>O novo lote foi cadastrado com a quantidade contada. A identificação do responsável e o horário do envio também constam nas observações do lote no iApp.</Text>}
      {record.state === "REJECTED" && <Text style={ui.error}>O iApp recusou o cadastro. Confira os dados e as permissões. Nenhum cadastro foi confirmado; você pode repetir o envio ou registrar outra contagem corrigida.</Text>}
      {uncertain && <View style={ui.card}><Text style={ui.error}>Não repita o cadastro por outra contagem. O lote pode já ter sido criado no iApp.</Text><Text style={ui.text}>Atualize a situação. Se o envio foi interrompido, um administrador deve conferir o resultado no iApp. Para envios em andamento, a conferência é liberada após cinco minutos.</Text></View>}
      {record.newLot && ["READY", "REJECTED"].includes(record.state) && canRegister && <Action title="Cadastrar lote no iApp" busy={working} onPress={() => setConfirming(true)} disabled={loading || record.countedQuantity <= 0 || record.unitCost == null} />}
      {record.newLot && record.state === "READY" && (!canRegister || record.countedQuantity <= 0 || record.unitCost == null) && <Text style={ui.hint}>{!canRegister ? "O responsável pela administração, supervisão ou produção pode confirmar o cadastro do novo lote." : "O cadastro exige quantidade positiva e custo unitário. Salve uma nova contagem com esses dados."}</Text>}
      {uncertain && canSupervise(role) && <Action secondary title={reconciling ? "Fechar conferência" : "Conferir envio no iApp"} disabled={working || loading} onPress={() => setReconciling(!reconciling)} />}
      {reconciling && canSupervise(role) && <View style={ui.card}><Text style={ui.label}>Conferência administrativa</Text><Text style={ui.text}>Confira o produto, lote e galpão no iApp e verifique se o envio já terminou antes de registrar o resultado.</Text>
        <Action secondary title={applied ? "✓ Lote foi cadastrado" : "Lote foi cadastrado"} disabled={working} onPress={() => setApplied(true)} />
        <Action secondary title={!applied ? "✓ Confirmei que não foi cadastrado" : "Confirmei que não foi cadastrado"} disabled={working} onPress={() => setApplied(false)} />
        {applied && <Field label="ID do lote no iApp *" value={externalId} onChangeText={setExternalId} keyboardType="number-pad" editable={!working} />}
        <Field label="Evidência da conferência *" value={evidence} maxLength={1000} onChangeText={setEvidence} multiline editable={!working} placeholder="Ex.: lote 123 encontrado no galpão A" />
        {!applied && <Text style={ui.error}>Esta confirmação liberará outro envio. Use somente após verificar que o cadastro não ocorreu.</Text>}
        <Action title="Salvar conferência" busy={working} onPress={reconcile} />
      </View>}
    </>}
    <Modal visible={confirming} transparent animationType="fade" onRequestClose={() => setConfirming(false)}>
      <View style={{ flex: 1, backgroundColor: "#000a", justifyContent: "center", padding: 20 }}><ScrollView style={{ maxHeight: "80%" }} contentContainerStyle={[ui.card, { gap: 16 }]}>
        <Text style={ui.product}>Confirmar cadastro no iApp</Text><Text style={ui.text}>{record?.productName}</Text>
        <Text style={ui.text}>Lote {record?.lot} · {record?.warehouseName}</Text><Text style={ui.text}>Entrada de {quantity(record?.countedQuantity)} {record?.unit}</Text>
        <Text style={ui.text}>Esta ação cria um novo lote com saldo. Seu usuário e o horário do envio serão registrados automaticamente.</Text>
        <Action title="Confirmar cadastro" onPress={register} busy={working} /><Action secondary title="Voltar à contagem" onPress={() => setConfirming(false)} disabled={working} />
      </ScrollView></View>
    </Modal>
  </InventoryScreen>;
}
