import { Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { AuthProvider, useAuth } from "../lib/auth";

function RootNavigator() {
  const { actorType, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={actorType === "EMPLOYEE"}>
        <Stack.Screen name="index" options={{ title: "Customers" }} />
        <Stack.Screen
          name="new-customer"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="customer/[id]"
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="reminders"
          options={{ headerShown: false }}
        />
        <Stack.Screen name="orders" options={{ headerShown: false }} />
        <Stack.Screen name="employee-order/[id]" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={actorType === "CUSTOMER"}>
        <Stack.Screen name="portal/index" options={{ headerShown: false }} />
        <Stack.Screen name="portal/new-invoice" options={{ headerShown: false }} />
        <Stack.Screen name="portal/new-payment" options={{ headerShown: false }} />
        <Stack.Screen name="portal/order/[id]" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!actorType}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}