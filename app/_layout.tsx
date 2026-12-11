import PwaRuntime from "@/components/PwaRuntime";
import FeedbackHost from "@/components/FeedbackHost";
import { Slot } from "expo-router";
import { StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <PwaRuntime />
        <Slot />
        <FeedbackHost />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0a0a1a" },
});
