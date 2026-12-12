import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { getConferenceQueue, conferenceLines } from "@/services/conference";
import { orderStatusLabel, type SincOrder } from "@/services/Order";

export default function ConferenceQueue() {
  const router = useRouter();
  const [orders, setOrders] = useState<SincOrder[]>([]);
  const [history, setHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError("");
    setOrders([]);
    getConferenceQueue().then(rows => { if (active) setOrders(rows); })
      .catch(() => { if (active) setError("Não foi possível carregar a fila. Toque em atualizar."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]));
  const pending = orders.filter(o => o.statusInterno === "separado");
  const done = orders.filter(o => o.statusInterno !== "separado");
  const refresh = () => setRevision(n => n + 1);
  return <SafeAreaView style={s.screen} edges={["top", "left", "right"]}>
    <View style={s.row}>
      <Text style={s.title}>Conferência</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Atualizar fila" hitSlop={12} onPress={refresh} disabled={loading}>
        <Ionicons name="refresh" size={24} color="#88d5ff" />
      </Pressable>
    </View>
    <View style={s.tabs}>
      {[false, true].map(past => <Pressable key={String(past)} accessibilityRole="tab"
        accessibilityState={{selected: history === past}} onPress={() => setHistory(past)}
        style={[s.tab, history === past && s.selected]}>
        <Text style={s.tabText}>{past ? `Conferidos (${done.length})` : `A conferir (${pending.length})`}</Text>
      </Pressable>)}
    </View>
    <FlatList data={history ? done : pending} keyExtractor={o => o.id}
      refreshing={loading} onRefresh={refresh}
      ListEmptyComponent={<Text style={s.sub}>{loading ? "Carregando pedidos…" : error ||
        (history ? "Nenhum pedido conferido." : "Nenhum pedido aguardando conferência para você.")}</Text>}
      renderItem={({item}) => <Pressable style={s.card} accessibilityRole="button"
        onPress={() => router.push({pathname: "/conferencia/[id]", params: {id: item.id}})}>
        <View style={s.row}>
          <Text style={s.number}>Pedido {item.numeroPedido}</Text>
          <Ionicons name="chevron-forward" size={20} color="#8bd5ff" />
        </View>
        <Text style={s.sub}>{item.nomeCliente || `Cliente ${item.cliente}`}</Text>
        <Text style={s.sub}>{item.itens.length} itens · {conferenceLines(item).length} lotes</Text>
        <Text style={s.state}>{history ? orderStatusLabel(item.statusInterno) : "Aguardando conferência"}</Text>
      </Pressable>} />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: {flex:1, backgroundColor:"#0a0e24",padding:18},
  row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  title:{fontSize:28,fontWeight:"700",color:"#a8d8ff"},
  tabs:{flexDirection:"row",padding:4,backgroundColor:"#151e39",borderRadius:14,marginVertical:20},
  tab:{flex:1,paddingVertical:12,borderRadius:11,alignItems:"center"},
  selected:{backgroundColor:"#304c9c"},
  tabText:{color:"#edf4ff",fontWeight:"600"},
  card:{padding:18,marginBottom:12,backgroundColor:"#151e39",borderRadius:16,gap:7},
  number:{fontSize:19,color:"#fff",fontWeight:"700"},
  sub:{fontSize:15,color:"#b6c6df"},
  state:{color:"#8bd5ff",fontWeight:"600",marginTop:6},
});
