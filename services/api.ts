import axios from "axios";
import { Platform } from "react-native";
import { router } from "expo-router";
import { clearAuth, getToken } from "./auth";

const api = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_URL || (Platform.OS === "web" ? "/api" : undefined),
  timeout: 5000,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use(async (config) => {
  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("Sem conexão. Nenhuma operação foi enviada. Reconecte e tente novamente.");
  }
  const token = await getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error?.response?.status === 401) {
      await clearAuth();
      router.replace("/(tabs)/login");
    }
    return Promise.reject(error);
  }
);

export { api };

