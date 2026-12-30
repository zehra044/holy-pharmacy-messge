import { useState } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";

export default function LoginScreen() {
  const { login, loginCustomer, registerCustomer } = useAuth();
  const [accountType, setAccountType] = useState<"EMPLOYEE" | "CUSTOMER">("EMPLOYEE");
  const [registering, setRegistering] = useState(false);
  const [username, setUsername] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    if (busy) return; // ignore double taps
    if (accountType === "EMPLOYEE" && (!email.trim() || !password)) {
      setError("Enter your email and password.");
      return;
    }
    if (accountType === "CUSTOMER") {
      if (!username.trim() || !password || (registering && (!phone.trim() || !customerName.trim()))) {
        setError(registering
          ? "Enter a username, your name, phone number and password."
          : "Enter your username and password.");
        return;
      }
      if (registering && password !== confirmPassword) {
        setError("The passwords do not match.");
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      if (accountType === "EMPLOYEE") {
        await login(email.trim().toLowerCase(), password);
      } else if (registering) {
        await registerCustomer({
          username: username.trim(),
          customerName: customerName.trim(),
          phone: phone.trim(),
          password,
          currency,
        });
      } else {
        await loginCustomer(username.trim(), password);
      }
      // On success this screen is replaced automatically.
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>
          <View style={styles.intro}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>+</Text>
            </View>
            <Text style={styles.eyebrow}>HOLY PHARMACY</Text>
            <Text style={styles.title}>
              {registering ? "Create your customer account" : "Welcome back"}
            </Text>
            <Text style={styles.subtitle}>
              {accountType === "EMPLOYEE"
                ? "Sign in to manage customer accounts and payments."
                : registering
                  ? "Your purchases, items, payments and balance stay in your private customer account."
                  : "Sign in to your independent customer account."}
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.accountTabs}>
              <Pressable
                style={[styles.accountTab, accountType === "EMPLOYEE" && styles.accountTabActive]}
                onPress={() => {
                  setAccountType("EMPLOYEE");
                  setRegistering(false);
                  setError(null);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: accountType === "EMPLOYEE" }}
              >
                <Text style={[styles.accountTabText, accountType === "EMPLOYEE" && styles.accountTabTextActive]}>
                  Staff
                </Text>
              </Pressable>
              <Pressable
                style={[styles.accountTab, accountType === "CUSTOMER" && styles.accountTabActive]}
                onPress={() => {
                  setAccountType("CUSTOMER");
                  setError(null);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: accountType === "CUSTOMER" }}
              >
                <Text style={[styles.accountTabText, accountType === "CUSTOMER" && styles.accountTabTextActive]}>
                  Customer
                </Text>
              </Pressable>
            </View>

            {accountType === "EMPLOYEE" ? (
              <>
                <Text style={styles.label}>Email address</Text>
                <TextInput
                  style={styles.input}
                  placeholder="you@company.com"
                  placeholderTextColor="#9aa69e"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                  value={email}
                  onChangeText={setEmail}
                />
              </>
            ) : (
              <>
                {registering ? (
                  <>
                    <Text style={styles.label}>Your name</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Full name"
                      placeholderTextColor="#9aa69e"
                      autoCapitalize="words"
                      value={customerName}
                      onChangeText={setCustomerName}
                    />
                  </>
                ) : null}
                <Text style={styles.label}>Username</Text>
                <TextInput
                  style={styles.input}
                  placeholder={registering ? "Choose a username" : "Enter your username"}
                  placeholderTextColor="#9aa69e"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="username"
                  returnKeyType="next"
                  value={username}
                  onChangeText={setUsername}
                />
                {registering ? (
                  <>
                    <Text style={styles.label}>Phone number</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Your phone number"
                      placeholderTextColor="#9aa69e"
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                    />
                    <Text style={styles.label}>Currency</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="USD"
                      placeholderTextColor="#9aa69e"
                      autoCapitalize="characters"
                      maxLength={3}
                      value={currency}
                      onChangeText={(value) => setCurrency(value.toUpperCase())}
                    />
                  </>
                ) : null}
              </>
            )}
            {accountType === "CUSTOMER" ? (
              <Text style={styles.customerHelp}>
                {registering
                  ? "Your customer account is separate from staff customer records."
                  : "Sign in to your private account, or create an independent customer account below."}
              </Text>
            ) : null}
            <Text style={styles.label}>
              {accountType === "CUSTOMER" && registering
                ? "Create password"
                : accountType === "CUSTOMER" ? "Customer password" : "Password"}
            </Text>
            <TextInput
              style={styles.input}
              placeholder={registering ? "At least 8 characters" : "Enter your password"}
              placeholderTextColor="#9aa69e"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              textContentType={registering ? "newPassword" : "password"}
              returnKeyType={registering ? "next" : "done"}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={registering ? undefined : onSubmit}
            />
            {accountType === "CUSTOMER" && registering ? (
              <>
                <Text style={styles.label}>Confirm password</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Re-enter your password"
                  placeholderTextColor="#9aa69e"
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  textContentType="newPassword"
                  returnKeyType="done"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onSubmitEditing={onSubmit}
                />
              </>
            ) : null}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              style={[styles.button, busy && styles.buttonBusy]}
              onPress={onSubmit}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>
                  {accountType === "CUSTOMER" && registering ? "Create customer account" : "Sign in"}
                </Text>
              )}
            </Pressable>
            {accountType === "CUSTOMER" ? (
              <Pressable
                style={styles.modeToggle}
                onPress={() => {
                  setRegistering((current) => !current);
                  setError(null);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.modeToggleText}>
                  {registering ? "Already have an account? Sign in" : "New customer? Create an account"}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.footer}>
            {accountType === "EMPLOYEE" ? "Secure access for your team" : "Your customer account is separate from staff records"}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 22,
    backgroundColor: "#f5f7f5",
  },
  scrollContent: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
  content: { width: "100%", maxWidth: 440, alignSelf: "center" },
  intro: { alignItems: "center", marginBottom: 26 },
  brandMark: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: "#e1f1e7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  brandMarkText: { color: "#147653", fontSize: 38, fontWeight: "400", lineHeight: 42 },
  eyebrow: { color: "#147653", fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  title: {
    color: "#183126",
    fontSize: 29,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 7,
    letterSpacing: -0.5,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: "#e7ece8",
  },
  accountTabs: {
    flexDirection: "row",
    backgroundColor: "#e9efea",
    borderRadius: 13,
    padding: 3,
    marginBottom: 18,
  },
  accountTab: {
    flex: 1,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  accountTabActive: { backgroundColor: "#fff" },
  accountTabText: { color: "#859188", fontSize: 13, fontWeight: "700" },
  accountTabTextActive: { color: "#4169e1" },
  subtitle: {
    fontSize: 15,
    color: "#7b8880",
    textAlign: "center",
    lineHeight: 22,
    marginTop: 8,
    maxWidth: 310,
  },
  label: {
    color: "#33443a",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 7,
    marginTop: 4,
  },
  customerHelp: {
    color: "#68776d",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#e2e8e3",
    backgroundColor: "#f9fbf9",
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: "#1d3025",
    marginBottom: 15,
  },
  error: { color: "#b63e32", fontSize: 14, lineHeight: 20, marginBottom: 8 },
  button: {
    backgroundColor: "#147653",
    borderRadius: 14,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  buttonBusy: { opacity: 0.7 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  modeToggle: { alignItems: "center", paddingVertical: 13 },
  modeToggleText: { color: "#4169e1", fontSize: 13, fontWeight: "700" },
  footer: { color: "#9aa59e", textAlign: "center", fontSize: 12, marginTop: 22 },
});
