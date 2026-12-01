import { InventoryState } from "@/services/InventoryApi";
import { useRouter } from "expo-router";
import { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TextInputProps, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const inventoryLabels: Record<InventoryState, string> = {
  COUNTED: "Contagem salva", READY: "Novo lote • aguardando cadastro", SENDING: "Envio em andamento",
  REGISTERED: "Cadastrado no iApp", REJECTED: "Cadastro recusado pelo iApp", UNCERTAIN: "Envio sem confirmação",
};
export function inventoryError(e: any): string {
  const data = e?.response?.data;
  return data?.validationErrors ? Object.values(data.validationErrors).join("\n") : data?.message ?? "Não foi possível confirmar a operação. Verifique a conexão e tente novamente.";
}
export function quantity(value: number | null | undefined) { return value == null ? "—" : Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 6 }); }
export function moment(value: string | null | undefined) { return value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"; }
export function displayDate(value: string | null | undefined) { const parts = value?.slice(0, 10).split("-"); return parts?.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : ""; }
export function isoDate(value: string): string | null {
  if (!value.trim()) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) throw new Error("Informe as datas no formato DD/MM/AAAA.");
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) throw new Error("Confira as datas informadas.");
  return iso;
}
export function InventoryScreen({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  return <SafeAreaView style={ui.root}><KeyboardAvoidingView style={ui.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/estoque")}><Text style={ui.link}>‹ Voltar</Text></TouchableOpacity>
      <Text style={ui.title}>{title}</Text>{children}
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={ui.field}><Text style={ui.label}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor="#738aa9" style={[ui.input, props.editable === false && { opacity: 0.65 }]} {...props} /></View>;
}
export function Action({ title, onPress, disabled, busy, secondary }: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean; secondary?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !!disabled || !!busy }} disabled={disabled || busy} onPress={onPress} style={[ui.action, secondary && ui.secondary, (disabled || busy) && { opacity: 0.45 }]}>
    {busy ? <ActivityIndicator color="#fff" /> : <Text style={ui.actionText}>{title}</Text>}
  </TouchableOpacity>;
}
export const ui = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0a0a1a" }, content: { padding: 20, paddingBottom: 64, gap: 14 },
  title: { color: "#d9ecff", fontSize: 24, fontWeight: "800" }, link: { color: "#9edaff", fontWeight: "700", fontSize: 15 },
  label: { color: "#b9d6f5", fontWeight: "700", fontSize: 14 }, field: { gap: 7 },
  input: { color: "#fff", backgroundColor: "#17264a", borderWidth: 1, borderColor: "#34537b", borderRadius: 10, padding: 13, fontSize: 15, minHeight: 48 },
  action: { backgroundColor: "#386ebd", padding: 15, minHeight: 50, borderRadius: 10, alignItems: "center" },
  secondary: { backgroundColor: "#17264a", borderColor: "#467cb5", borderWidth: 1 }, actionText: { color: "#fff", fontWeight: "700", textAlign: "center" },
  card: { backgroundColor: "#17264a", borderRadius: 12, padding: 15, gap: 7, borderWidth: 1, borderColor: "#2a436b" },
  product: { color: "#fff", fontSize: 17, fontWeight: "700" }, text: { color: "#b4cbea", fontSize: 14, lineHeight: 21 },
  hint: { color: "#8aa9cd", fontSize: 12, lineHeight: 18 }, error: { color: "#ffb3b3", fontSize: 14, lineHeight: 21 },
  success: { color: "#8be0b5", fontSize: 14, lineHeight: 21 }, row: { flexDirection: "row", gap: 10, alignItems: "center" },
  badge: { color: "#a6d4ff", fontWeight: "700", fontSize: 13 }, divider: { height: 1, backgroundColor: "#2a436b", marginVertical: 5 },
});
