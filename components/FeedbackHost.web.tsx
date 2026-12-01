import { useEffect, useState } from "react";
import { Modal, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { dismissFeedback, subscribeFeedback } from "@/services/feedback.web";
import { ui } from "./inventory-ui";

type Notice = Parameters<Parameters<typeof subscribeFeedback>[0]>[0];
export default function FeedbackHost() {
  const [notice, setNotice] = useState<Notice>(null);
  useEffect(() => subscribeFeedback(setNotice), []);
  return <Modal transparent visible={notice !== null} animationType="fade" onRequestClose={() => {
    const cancel = notice?.buttons.findIndex(b => b.style === "cancel") ?? -1;
    if (cancel >= 0) dismissFeedback(cancel);
  }}>
    <View style={{ flex: 1, backgroundColor: "#000b", justifyContent: "center", alignItems: "center", padding: 20 }}>
      <ScrollView style={{ maxWidth: 520, width: "100%", maxHeight: "85%", flexGrow: 0 }} contentContainerStyle={[ui.card, { gap: 18 }]}>
        <Text accessibilityRole="header" style={ui.product}>{notice?.title}</Text><Text style={ui.text}>{notice?.message}</Text>
        {notice?.buttons.map((button, index) => <TouchableOpacity accessibilityRole="button" key={index} onPress={() => dismissFeedback(index)}
          style={[ui.action, button.style === "cancel" && ui.secondary, button.style === "destructive" && { backgroundColor: "#952f44" }]}>
          <Text style={ui.actionText}>{button.text ?? "OK"}</Text>
        </TouchableOpacity>)}
      </ScrollView>
    </View>
  </Modal>;
}
