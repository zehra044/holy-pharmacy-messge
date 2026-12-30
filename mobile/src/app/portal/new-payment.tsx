import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import AppIcon from '../../components/AppIcon';
import DateField from '../../components/DateField';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { endOfToday, formatDateDisplay } from '../../lib/date';
import { formatMoney } from '../../lib/money';
import type { CustomerWorkspaceInvoice } from '../../lib/types';

function today() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export default function NewPaymentScreen() {
  const { customerWorkspace } = useAuth();
  const currency = customerWorkspace?.currency ?? 'USD';
  const currencySymbol = currency === 'USD' ? '$' : `${currency} `;
  const [amount, setAmount] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [invoices, setInvoices] = useState<CustomerWorkspaceInvoice[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [paymentDate, setPaymentDate] = useState(today());
  const [idempotencyKey, setIdempotencyKey] = useState(() => Crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api<{ invoices: CustomerWorkspaceInvoice[] }>('/api/customer-portal/invoices')
      .then((result) => {
        if (active) setInvoices(result.invoices);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Could not load purchases.');
      })
      .finally(() => {
        if (active) setLoadingInvoices(false);
      });
    return () => { active = false; };
  }, []);

  const openInvoices = invoices.filter((invoice) =>
    invoice.status === 'POSTED' && Number(invoice.remainingAmount ?? invoice.amount) > 0
  );
  const selectedInvoice = openInvoices.find((invoice) => invoice.id === selectedInvoiceId) ?? null;

  async function savePayment() {
    if (saving) return;
    setSaving(true);
    setAttempted(true);
    setError(null);
    try {
      const result = await api<{
        alreadyRecorded: boolean;
        balance: { balance: string; currency: string };
      }>('/api/customer-portal/payments', {
        method: 'POST',
        body: { amount: amount.trim(), receiptNumber: receiptNumber.trim(), paymentDate, invoiceId: selectedInvoiceId, idempotencyKey },
      });
      Alert.alert(
        result.alreadyRecorded ? 'Payment already recorded' : 'Cash payment recorded',
        result.alreadyRecorded
          ? 'This payment was already recorded and was not subtracted from your balance twice.'
          : `Your balance is now ${formatMoney(result.balance.balance, result.balance.currency === 'USD' ? '$' : `${result.balance.currency} `)}.`,
        [{ text: 'Done', onPress: () => router.replace('/portal') }]
      );
    } catch (err) {
      if (err instanceof ApiError && [400, 409].includes(err.status)) {
        setAttempted(false);
        setIdempotencyKey(Crypto.randomUUID());
      }
      setError(
        err instanceof ApiError
          ? err.details?.join('\n') ?? err.message
          : 'Could not record this payment. You can retry safely.'
      );
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (saving) return;
    if (!selectedInvoice) {
      setError('Choose a purchase to apply this payment to.');
      return;
    }
    if (!receiptNumber.trim()) {
      setError('Enter the receipt number for this payment.');
      return;
    }
    if (receiptNumber.trim().length > 60) {
      setError('Receipt number must be 60 characters or fewer.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) {
      setError('Enter a payment amount greater than zero, with up to two decimal places.');
      return;
    }
    if (Number(amount) > Number(selectedInvoice.remainingAmount ?? selectedInvoice.amount)) {
      setError('Payment cannot be greater than the remaining balance on the selected purchase.');
      return;
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) ||
      Number.isNaN(new Date(`${paymentDate}T00:00:00`).getTime())
    ) {
      setError('Choose a valid payment date.');
      return;
    }
    setError(null);
    Alert.alert(
      'Record this cash payment?',
      `${formatMoney(amount.trim(), currencySymbol)} will be applied to this purchase and reduce your balance.`,
      [
        { text: 'Review payment', style: 'cancel' },
        { text: 'Record payment', onPress: () => void savePayment() },
      ]
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityRole="button">
          <AppIcon name="back" size={20} color="#4169e1" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>ACCOUNT PAYMENT</Text>
          <Text style={styles.headerTitle}>Payment</Text>
        </View>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            Choose the purchase you are paying for. The payment will be recorded against it and reduce your balance.
          </Text>

          <Text style={styles.label}>Choose purchase</Text>
          {loadingInvoices ? <ActivityIndicator color="#147653" style={styles.loader} /> : openInvoices.length ? (
            openInvoices.map((invoice) => {
              const due = invoice.remainingAmount ?? invoice.amount;
              const selected = selectedInvoiceId === invoice.id;
              const itemSummary = invoice.items.slice(0, 3).map((item) => item.productName).join(', ');
              return (
                <Pressable
                  key={invoice.id}
                  style={[styles.purchaseOption, selected && styles.purchaseOptionSelected]}
                  onPress={() => {
                    setSelectedInvoiceId(invoice.id);
                    setError(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View style={styles.purchaseCopy}>
                    <Text style={styles.purchaseTitle}>
                      {invoice.invoiceNumber ? `Invoice ${invoice.invoiceNumber}` : `Purchase · ${formatDateDisplay(invoice.collectionDate)}`}
                    </Text>
                    <Text style={styles.purchaseItems} numberOfLines={2}>
                      {itemSummary || `${invoice.items.length} items`}
                    </Text>
                  </View>
                  <View style={styles.purchaseBalance}>
                    <Text style={styles.purchaseDue}>{formatMoney(due, currencySymbol)}</Text>
                    <Text style={styles.purchaseDueLabel}>remaining</Text>
                  </View>
                </Pressable>
              );
            })
          ) : (
            <View style={styles.emptyPurchases}>
              <Text style={styles.emptyText}>No purchases have an outstanding balance.</Text>
              <Pressable style={styles.addPurchaseButton} onPress={() => router.push('/portal/new-invoice')}>
                <Text style={styles.addPurchaseText}>Record a purchase</Text>
              </Pressable>
            </View>
          )}

          <Text style={styles.label}>Amount paid</Text>
          <TextInput
            style={styles.input}
            value={amount}
            onChangeText={setAmount}
            placeholder="0.00"
            keyboardType="decimal-pad"
            editable={!attempted}
          />

          <Text style={styles.label}>Receipt number</Text>
          <TextInput
            style={styles.input}
            value={receiptNumber}
            onChangeText={setReceiptNumber}
            placeholder="Enter receipt number"
            autoCapitalize="characters"
            maxLength={60}
            editable={!attempted}
          />

          <Text style={styles.label}>Payment date</Text>
          <DateField
            value={paymentDate}
            onChange={setPaymentDate}
            maximumDate={endOfToday()}
            disabled={attempted}
          />

          <View style={styles.infoCard}>
            <Text style={styles.infoText}>
              Payment method is cash. Only record money you have already paid; the entry immediately changes your account balance.
            </Text>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable style={[styles.submit, saving && styles.disabled]} onPress={submit} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : (
              <Text style={styles.submitText}>
                {attempted ? 'Retry payment recording' : 'Record payment & update balance'}
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  flex: { flex: 1 },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, gap: 12, backgroundColor: '#f9fbf9', borderBottomWidth: 1, borderBottomColor: '#e9eeea' },
  backButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#eef2ff', alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#628471', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  headerTitle: { color: '#25382d', fontSize: 17, fontWeight: '800', marginTop: 2 },
  content: { padding: 17, paddingBottom: 35 },
  intro: { color: '#718078', fontSize: 13, lineHeight: 19, marginBottom: 17 },
  label: { color: '#32463a', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: { backgroundColor: '#f8faf8', borderColor: '#e2e8e3', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: '#1d3025', fontSize: 14, marginBottom: 11 },
  loader: { marginVertical: 18 },
  purchaseOption: { backgroundColor: '#fff', borderColor: '#e2e8e3', borderWidth: 1, borderRadius: 14, padding: 13, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  purchaseOptionSelected: { backgroundColor: '#f0f5ff', borderColor: '#4169e1' },
  purchaseCopy: { flex: 1 },
  purchaseTitle: { color: '#24372d', fontSize: 13, fontWeight: '700' },
  purchaseItems: { color: '#87938b', fontSize: 11, marginTop: 4 },
  purchaseBalance: { alignItems: 'flex-end' },
  purchaseDue: { color: '#147653', fontSize: 14, fontWeight: '800' },
  purchaseDueLabel: { color: '#87938b', fontSize: 10, marginTop: 2 },
  emptyPurchases: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e8ede9', padding: 14, marginBottom: 12 },
  emptyText: { color: '#87938b', fontSize: 12, lineHeight: 18 },
  addPurchaseButton: { alignSelf: 'flex-start', paddingVertical: 8 },
  addPurchaseText: { color: '#4169e1', fontSize: 12, fontWeight: '700' },
  infoCard: { backgroundColor: '#fff8e9', borderWidth: 1, borderColor: '#f1e3be', borderRadius: 12, padding: 12, marginBottom: 13 },
  infoText: { color: '#7b6330', fontSize: 12, lineHeight: 18 },
  error: { color: '#b63e32', fontSize: 13, lineHeight: 19, marginBottom: 10 },
  submit: { minHeight: 50, borderRadius: 14, backgroundColor: '#147653', alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
});
