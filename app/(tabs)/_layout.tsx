import { Ionicons } from "@expo/vector-icons";
import { Tabs, useSegments } from "expo-router";
import { useEffect, useState } from "react";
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
  return <Ionicons name={name} size={size} color={color} />;
}

export default function TabsLayout() {
  const segments = useSegments();
  const route = segments.join("/");
  const [canViewReports, setCanViewReports] = useState(false);
  useEffect(() => {
    let active = true;
    getUser().then(user => { if(active) setCanViewReports(["ADMIN","SUPERVISOR"].includes(user?.role.replace(/^ROLE_/,"") ?? "")); }).catch(() => { if(active) setCanViewReports(false); });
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
        tabBarActiveTintColor: "#7ec8ff",
        tabBarInactiveTintColor: "#3a4a6a",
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
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="cube-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="pedidos"
        options={{
          title: "Pedidos",
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="receipt-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="producao"
        options={{
          title: "Produção",
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="construct-outline" color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen name="relatorios" options={{
        title: "Relatórios", href: canViewReports ? undefined : null,
        tabBarIcon: ({ color, size }) => <TabIcon name="bar-chart-outline" color={color} size={size} />,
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
