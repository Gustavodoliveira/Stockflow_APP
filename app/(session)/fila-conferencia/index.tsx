import { Action, inventoryError, ui } from "@/components/inventory-ui";
import { clearAuth, getUser } from "@/services/auth";
import { listConferenceQueue, orderStatusLabel, SincOrder } from "@/services/Order";
import { isConferent } from "@/services/orderConference";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ConferenceQueueScreen() {
  const router=useRouter();
  const [rows,setRows]=useState<SincOrder[]>([]),[error,setError]=useState("");
  const [busy,setBusy]=useState(false),[revision,refresh]=useState(0);
  useFocusEffect(useCallback(()=>{
    let active=true;
    setBusy(true);setError("");setRows([]);
    (async()=>{
      const user=await getUser();
      if(!active)return;
      if(!isConferent(user?.role)) {router.replace("/pedidos");return;}
      const data=await listConferenceQueue();
      if(active)setRows(data);
    })().catch(e=>{if(active)setError(inventoryError(e));})
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[router,revision]));
  return <SafeAreaView style={ui.root}><FlatList data={rows} keyExtractor={r=>r.id}
    contentContainerStyle={{padding:12,gap:8}} refreshing={busy} onRefresh={()=>refresh(n=>n+1)}
    ListHeaderComponent={<View style={{gap:8}}>
      <Text style={ui.title}>Fila de conferência</Text>
      <Text style={ui.hint}>Pedidos Omie atribuídos a você.</Text>
      <Action title="Atualizar fila" onPress={()=>refresh(n=>n+1)} disabled={busy}/>
      <Action title="Consultar estoque" secondary onPress={()=>router.push("/estoque")}/>
      <Action title="Sair" secondary onPress={()=>void clearAuth().then(()=>router.replace("/login")).catch(()=>setError("Não foi possível sair."))} />
      {!!error&&<Text accessibilityLiveRegion="polite" style={ui.error}>{error}</Text>}
    </View>}
    renderItem={({item})=><View style={ui.card}>
      <Text style={ui.product}>Pedido {item.numeroPedido}</Text>
      <Text style={ui.text}>{item.nomeCliente||`Cliente #${item.cliente}`} · {orderStatusLabel(item.statusInterno)}</Text>
      <Action title={item.statusInterno==="separado"?"Conferir":"Ver conferência"}
        onPress={()=>router.push({pathname:"/conferencia/[id]",params:{id:item.id}})}/>
    </View>}
    ListEmptyComponent={!busy&&!error?<Text style={ui.hint}>Nenhum pedido disponível para conferência.</Text>:null}
  /></SafeAreaView>;
}
