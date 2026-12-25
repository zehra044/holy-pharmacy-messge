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
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    if (busy) return; // ignore double taps
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(email.trim().toLowerCase(), password);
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
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Sign in to manage customer accounts and payments.
            </Text>
          </View>

          <View style={styles.card}>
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
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your password"
              placeholderTextColor="#9aa69e"
              secureTextEntry
              textContentType="password"
              returnKeyType="done"
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={onSubmit}
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              style={[styles.button, busy && styles.buttonBusy]}
              onPress={onSubmit}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Sign in</Text>
              )}
            </Pressable>
          </View>
          <Text style={styles.footer}>Secure access for your team</Text>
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
  footer: { color: "#9aa59e", textAlign: "center", fontSize: 12, marginTop: 22 },
});
