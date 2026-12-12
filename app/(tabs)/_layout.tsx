import { Ionicons } from "@expo/vector-icons";
import { Tabs, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { getUser } from "@/services/auth";

const activeTint = "#7ec8ff";
const inactiveTint = "#3a4a6a";

type IoniconsName = React.ComponentProps<typeof Ionicons>["name"];

function TabIcon({
  name,
  focused,
  size,
}: {
  name: IoniconsName;
  focused: boolean;
  size: number;
}) {
  return <Ionicons name={name} size={size} color={focused ? activeTint : inactiveTint} />;
}

export default function TabsLayout() {
  const segments = useSegments();
  const route = segments.join("/");
  const [canConfer, setCanConfer] = useState(false);
  const [canViewReports, setCanViewReports] = useState(false);
  useEffect(() => {
    let active = true;
    getUser().then(user => {
      if (!active) return;
      const role = user?.role.replace(/^ROLE_/, "") ?? "";
      setCanViewReports(["ADMIN", "SUPERVISOR"].includes(role));
      setCanConfer(["ADMIN", "SUPERVISOR", "CONFERENT"].includes(role));
    }).catch(() => {
      if (active) { setCanViewReports(false); setCanConfer(false); }
    });
    return () => { active = false; };
  }, [route]);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#0a0a1a",
          borderTopColor: "#1a3a8a",
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: activeTint,
        tabBarInactiveTintColor: inactiveTint,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="estoque"
        options={{
          title: "Estoque",
          tabBarIcon: ({ focused, size }) => (
            <TabIcon name="cube-outline" focused={focused} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="pedidos"
        options={{
          title: "Pedidos",
          tabBarIcon: ({ focused, size }) => (
            <TabIcon name="receipt-outline" focused={focused} size={size} />
          ),
        }}
      />
      <Tabs.Screen name="conferencia" options={{
        title: "Conferência", href: canConfer ? undefined : null,
        tabBarIcon: ({ focused, size }) => <TabIcon name="clipboard-outline" focused={focused} size={size} />,
      }} />
      <Tabs.Screen
        name="producao"
        options={{
          title: "Produção",
          tabBarIcon: ({ focused, size }) => (
            <TabIcon name="construct-outline" focused={focused} size={size} />
          ),
        }}
      />
      <Tabs.Screen name="relatorios" options={{
        title: "Relatórios", href: canViewReports ? undefined : null,
        tabBarIcon: ({ focused, size }) => <TabIcon name="bar-chart-outline" focused={focused} size={size} />,
      }} />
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
