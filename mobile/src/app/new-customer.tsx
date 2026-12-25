import { useState } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ApiError, api } from '../lib/api';
import type { Customer } from '../lib/types';
import AppIcon from '../components/AppIcon';

export default function NewCustomerScreen() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function saveCustomer() {
    if (saving) return;
    setError(null);
    setSaving(true);

    try {
      await api<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: { name, phone, notes },
      });
      router.back();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.details?.join('\n') ?? err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to customers"
        >
          <AppIcon name="back" size={20} color="#1e3b2d" />
        </Pressable>
        <Text style={styles.headerTitle}>Customer profile</Text>
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.intro}>
            <View style={styles.icon}>
              <AppIcon name="person" size={27} color="#147653" />
            </View>
            <Text style={styles.title}>Add a customer</Text>
            <Text style={styles.subtitle}>
              Save their contact details to start tracking their account.
            </Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>Full name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Amina Hassan"
              placeholderTextColor="#94a3b8"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              autoCorrect={false}
              maxLength={120}
              returnKeyType="next"
            />

            <Text style={styles.label}>Phone number</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 061 234 5678"
              placeholderTextColor="#94a3b8"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={24}
            />
            <Text style={styles.hint}>
              Local numbers are saved with your business country code.
            </Text>

            <Text style={styles.label}>Notes <Text style={styles.optional}>Optional</Text></Text>
            <TextInput
              style={[styles.input, styles.notes]}
              placeholder="Add any useful account details"
              placeholderTextColor="#94a3b8"
              value={notes}
              onChangeText={setNotes}
              maxLength={500}
              multiline
              textAlignVertical="top"
            />

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.submit, saving && styles.submitBusy]}
              onPress={() => void saveCustomer()}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitText}>Save customer</Text>
              )}
            </Pressable>
            <Pressable
              style={styles.cancel}
              onPress={() => router.back()}
              disabled={saving}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  flex: { flex: 1 },
  header: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#e9eeea',
    backgroundColor: '#f9fbf9',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: '#e8f2eb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: '#25382d', fontSize: 15, fontWeight: '700', marginLeft: 13 },
  content: { flexGrow: 1, padding: 22, paddingBottom: 36 },
  intro: { alignItems: 'center', marginTop: 12, marginBottom: 28 },
  icon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: '#e0f2e9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { color: '#10251e', fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: {
    color: '#718078',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 300,
  },
  form: {
    backgroundColor: '#fff',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e7ece8',
  },
  label: { color: '#1e332b', fontSize: 14, fontWeight: '700', marginBottom: 8 },
  optional: { color: '#8b9891', fontWeight: '500' },
  input: {
    backgroundColor: '#f8faf8',
    borderColor: '#e2e8e3',
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: '#172b22',
    fontSize: 16,
    marginBottom: 18,
  },
  hint: { color: '#829087', fontSize: 12, marginTop: -11, marginBottom: 18 },
  notes: { minHeight: 100, marginBottom: 18 },
  errorBox: {
    backgroundColor: '#fff1ef',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { color: '#b63e32', fontSize: 14, lineHeight: 20 },
  submit: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#147653',
    borderRadius: 14,
  },
  submitBusy: { opacity: 0.7 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: 14, marginTop: 3 },
  cancelText: { color: '#65736b', fontSize: 15, fontWeight: '600' },
});
