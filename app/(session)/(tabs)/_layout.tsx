import { Ionicons } from "@expo/vector-icons";
import { Tabs, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getUser } from "@/services/auth";

type IoniconsName = React.ComponentProps<typeof Ionicons>["name"];

function TabIcon({
  name,
  color,
  size,
}: {
  name: IoniconsName;
  color: string;
  size: number;
}) {
  return <Ionicons name={name} size={Math.min(size, 21)} color={color} />;
}

export default function TabsLayout() {
  const segments = useSegments();
  const { bottom } = useSafeAreaInsets();
  const inLogin = segments.some(segment => segment === "login");
  const [role, setRole] = useState("");
  const canViewProduction = ["ADMIN", "SUPERVISOR", "PRODUCTION"].includes(role);
  const canViewReports = ["ADMIN", "SUPERVISOR"].includes(role);
  useEffect(() => {
    let active = true;
    if (inLogin) { setRole(""); return; }
    getUser().then(user => { if (active) setRole(user?.role?.trim().toUpperCase().replace(/^ROLE_/, "") ?? ""); })
      .catch(() => { if (active) setRole(""); });
    return () => { active = false; };
  }, [inLogin]);
  const canViewOrders = ["ADMIN", "SUPERVISOR", "PICKER"].includes(role);
  return (
    <Tabs
      initialRouteName="estoque"
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#0a0a1a",
          borderTopColor: "#1a3a8a",
          borderTopWidth: 1,
          height: 48 + bottom,
          paddingBottom: 4 + bottom,
          paddingTop: 4,
        },
        tabBarActiveTintColor: "#7ec8ff",
        tabBarInactiveTintColor: "#a6b8d7",
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="estoque"
        options={{
          title: "Estoque",
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="cube-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Protected guard={canViewOrders}>
      <Tabs.Screen
        name="pedidos"
        options={{
          title: "Pedidos",
          href: "/pedidos",
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="receipt-outline" color={color} size={size} />
          ),
        }}
      />
      </Tabs.Protected>
      <Tabs.Protected guard={canViewProduction}>
        <Tabs.Screen name="producao" options={{
          title: "Produção",
          tabBarIcon: ({ color, size }) => <TabIcon name="construct-outline" color={color} size={size} />,
        }} />
      </Tabs.Protected>
      <Tabs.Protected guard={canViewReports}>
        <Tabs.Screen name="relatorios" options={{
          title: "Relatórios",
          tabBarIcon: ({ color, size }) => <TabIcon name="bar-chart-outline" color={color} size={size} />,
        }} />
      </Tabs.Protected>
      <Tabs.Screen
        name="login"
        options={{
          href: null,
          tabBarStyle: { display: "none" },
        }}
      />
    </Tabs>
  );
}
