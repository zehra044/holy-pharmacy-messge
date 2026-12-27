import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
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
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { calculateExpectedOrderTotal, calculateLineAmount } from '../../lib/order-money';
import type { CustomerOrder, OrderType } from '../../lib/types';

type ProductDraft = { key: string; name: string; quantity: string; price: string };

function today() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function newProduct(): ProductDraft {
  return { key: Crypto.randomUUID(), name: '', quantity: '1', price: '' };
}

export default function NewOrderScreen() {
  const { type: routeType } = useLocalSearchParams<{ type?: string }>();
  const { customerAccount } = useAuth();
  const type: OrderType = routeType === 'ALREADY_TAKEN' ? 'ALREADY_TAKEN' : 'REQUEST';
  const isTaken = type === 'ALREADY_TAKEN';
  const currency = customerAccount?.business.currency ?? 'USD';
  const currencySymbol = currency === 'USD' ? '$' : `${currency} `;
  const [items, setItems] = useState<ProductDraft[]>([newProduct()]);
  const [notes, setNotes] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [collectionDate, setCollectionDate] = useState(today());
  const [idempotencyKey, setIdempotencyKey] = useState(() => Crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const estimatedTotal = calculateExpectedOrderTotal(items.map((item) => ({
    quantity: item.quantity.trim(),
    expectedUnitPrice: item.price.trim() || null,
  })));

  function updateItem(key: string, field: keyof ProductDraft, value: string) {
    setItems((current) => current.map((item) => item.key === key ? { ...item, [field]: value } : item));
  }

  async function saveOrder() {
    if (saving) return;
    setSaving(true);
    setAttempted(true);
    setError(null);
    try {
      const result = await api<{ order: CustomerOrder; alreadyRecorded: boolean }>('/api/orders', {
        method: 'POST',
        body: {
          type,
          idempotencyKey,
          notes: notes.trim() || null,
          ...(isTaken ? { collectionDate, invoiceNumber: invoiceNumber.trim() } : {}),
          items: items.map((item) => ({
            productName: item.name.trim(),
            quantity: item.quantity.trim(),
            expectedUnitPrice: item.price.trim() || null,
          })),
        },
      });
      Alert.alert(
        result.alreadyRecorded
          ? isTaken ? 'Invoice already recorded' : 'Order already submitted'
          : isTaken ? 'Invoice recorded' : 'Order submitted',
        isTaken
          ? result.alreadyRecorded
            ? 'This invoice was already recorded. It was not added to your balance a second time.'
            : 'The invoice has been added to your balance.'
          : 'Your request is awaiting employee review. It is not approved or added to your balance yet.',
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
          : 'Could not submit this request. You can retry safely.'
      );
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (saving) return;
    if (isTaken && (!invoiceNumber.trim() || invoiceNumber.trim().length > 100)) {
      setError('Enter the invoice number shown on your Holy Pharmacy invoice.');
      return;
    }
    const invalidItems = items.some((item) =>
      !item.name.trim() ||
      !/^\d+(\.\d{1,3})?$/.test(item.quantity.trim()) ||
      Number(item.quantity) <= 0 ||
      ((isTaken || item.price.trim()) &&
        (!/^\d+(\.\d{1,2})?$/.test(item.price.trim()) || Number(item.price) <= 0))
    );
    if (invalidItems) {
      setError(isTaken
        ? 'Enter a product name, valid quantity, and unit price for every invoice item.'
        : 'Enter a product name and valid quantity for every item. Prices are optional.');
      return;
    }
    if (
      isTaken &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(collectionDate) ||
        Number.isNaN(new Date(`${collectionDate}T00:00:00`).getTime()))
    ) {
      setError('Enter the collection date in YYYY-MM-DD format.');
      return;
    }

    setError(null);
    if (isTaken) {
      if (!estimatedTotal) {
        setError('Enter a valid quantity and unit price for every invoice item.');
        return;
      }
      Alert.alert(
        'Add this invoice to your balance?',
        `Invoice ${invoiceNumber.trim()} will immediately add ${formatMoney(estimatedTotal, currencySymbol)} to your balance. Check the invoice details before continuing.`,
        [
          { text: 'Review invoice', style: 'cancel' },
          { text: 'Add to balance', onPress: () => void saveOrder() },
        ],
      );
      return;
    }
    void saveOrder();
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityRole="button">
          <AppIcon name="back" size={20} color="#1e3b2d" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{isTaken ? 'ACCOUNT RECORD' : 'PRODUCT REQUEST'}</Text>
          <Text style={styles.headerTitle}>{isTaken ? 'Record supplier invoice' : 'New order'}</Text>
        </View>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            {isTaken
              ? 'Enter the items and prices from the invoice Holy Pharmacy gave you. The invoice total will be added to your balance.'
              : 'Tell the pharmacy what products you need. This is a request, not a confirmed order.'}
          </Text>
          {isTaken ? (
            <>
              <Text style={styles.label}>Invoice number</Text>
              <TextInput
                style={styles.input}
                value={invoiceNumber}
                onChangeText={setInvoiceNumber}
                placeholder="Enter the number from your invoice"
                maxLength={100}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!attempted}
              />
              <Text style={styles.label}>Collection date</Text>
              <TextInput
                style={styles.input}
                value={collectionDate}
                onChangeText={setCollectionDate}
                placeholder="YYYY-MM-DD"
                maxLength={10}
                editable={!attempted}
              />
            </>
          ) : null}

          <View style={styles.sectionHeading}>
            <Text style={styles.sectionTitle}>Products</Text>
            <Text style={styles.optional}>Up to 50</Text>
          </View>
          {items.map((item, index) => {
            const lineAmount = calculateLineAmount(item.quantity.trim(), item.price.trim() || null);
            return (
            <View key={item.key} style={styles.itemCard}>
              <View style={styles.itemHeading}>
                <Text style={styles.itemNumber}>Product {index + 1}</Text>
                {items.length > 1 ? (
                  <Pressable
                    onPress={() => setItems((current) => current.filter((entry) => entry.key !== item.key))}
                    disabled={attempted}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove product ${index + 1}`}
                  >
                    <AppIcon name="close" size={18} color="#8a9890" />
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.label}>Product name</Text>
              <TextInput
                style={styles.input}
                value={item.name}
                onChangeText={(value) => updateItem(item.key, 'name', value)}
                placeholder="e.g. Vitamin C"
                maxLength={120}
                editable={!attempted}
              />
              <View style={styles.inlineFields}>
                <View style={styles.inlineField}>
                  <Text style={styles.label}>Quantity</Text>
                  <TextInput
                    style={styles.input}
                    value={item.quantity}
                    onChangeText={(value) => updateItem(item.key, 'quantity', value)}
                    keyboardType="decimal-pad"
                    placeholder="1"
                    editable={!attempted}
                  />
                </View>
                <View style={styles.inlineField}>
                  <Text style={styles.label}>{isTaken ? 'Unit price' : 'Expected unit price'}</Text>
                  <TextInput
                    style={styles.input}
                    value={item.price}
                    onChangeText={(value) => updateItem(item.key, 'price', value)}
                    keyboardType="decimal-pad"
                    placeholder={isTaken ? 'Required' : 'Optional'}
                    editable={!attempted}
                  />
                </View>
              </View>
              {isTaken ? (
                <View style={styles.lineAmount}>
                  <Text style={styles.lineAmountLabel}>Item amount</Text>
                  <Text style={styles.lineAmountValue}>
                    {lineAmount ? formatMoney(lineAmount, currencySymbol) : 'Enter quantity and price'}
                  </Text>
                </View>
              ) : null}
            </View>
            );
          })}
          {isTaken ? (
            <View style={styles.estimateCard}>
              <View style={styles.estimateCopy}>
                <Text style={styles.estimateLabel}>Estimated order total</Text>
                <Text style={styles.estimateHint}>Based on the prices you entered</Text>
              </View>
              <Text style={styles.estimateAmount}>
                {estimatedTotal ? formatMoney(estimatedTotal, currencySymbol) : '—'}
              </Text>
            </View>
          ) : null}
          <Pressable
            style={[styles.addItem, attempted && styles.disabled]}
            onPress={() => setItems((current) => [...current, newProduct()])}
            disabled={attempted || items.length >= 50}
          >
            <AppIcon name="add" size={18} color="#176849" />
            <Text style={styles.addItemText}>Add another product</Text>
          </Pressable>

          <Text style={styles.label}>Notes <Text style={styles.optional}>Optional</Text></Text>
          <TextInput
            style={[styles.input, styles.notes]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Add instructions or details"
            maxLength={1000}
            multiline
            textAlignVertical="top"
            editable={!attempted}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.infoCard}>
            <Text style={styles.infoText}>
              {isTaken
                ? 'Submitting this invoice immediately adds its entered total to your balance. Only record a real Holy Pharmacy invoice, and check the invoice number to avoid duplicates.'
                : 'The pharmacy will review your request. Approval does not mean the products have been collected.'}
            </Text>
          </View>
          <Pressable style={[styles.submit, saving && styles.disabled]} onPress={() => void submit()} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" /> : (
              <Text style={styles.submitText}>
                {isTaken
                  ? attempted ? 'Retry invoice recording' : 'Record invoice & update balance'
                  : attempted ? 'Retry submission' : 'Submit for review'}
              </Text>
            )}
          </Pressable>
          <Text style={styles.accountHint}>
            Submitting as {customerAccount?.customer.name ?? 'your customer account'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  flex: { flex: 1 },
  header: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, gap: 12, backgroundColor: '#f9fbf9', borderBottomWidth: 1, borderBottomColor: '#e9eeea' },
  backButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#e8f2eb', alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#628471', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  headerTitle: { color: '#25382d', fontSize: 17, fontWeight: '800', marginTop: 2 },
  content: { padding: 17, paddingBottom: 35 },
  intro: { color: '#718078', fontSize: 13, lineHeight: 19, marginBottom: 17 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sectionTitle: { color: '#24372d', fontSize: 16, fontWeight: '800' },
  optional: { color: '#8b9891', fontSize: 11, fontWeight: '500' },
  itemCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e7ece8', borderRadius: 16, padding: 14, marginBottom: 9 },
  itemHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  itemNumber: { color: '#176849', fontSize: 13, fontWeight: '800' },
  label: { color: '#32463a', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: { backgroundColor: '#f8faf8', borderColor: '#e2e8e3', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: '#1d3025', fontSize: 14, marginBottom: 11 },
  inlineFields: { flexDirection: 'row', gap: 10 },
  inlineField: { flex: 1 },
  lineAmount: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#edf0ed', paddingTop: 10, marginTop: 1 },
  lineAmountLabel: { color: '#728077', fontSize: 12, fontWeight: '600' },
  lineAmountValue: { color: '#176849', fontSize: 13, fontWeight: '800' },
  estimateCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#173d2e', borderRadius: 15, padding: 15, marginBottom: 13 },
  estimateCopy: { flex: 1, marginRight: 10 },
  estimateLabel: { color: '#fff', fontSize: 14, fontWeight: '800' },
  estimateHint: { color: '#c4ddce', fontSize: 11, marginTop: 4 },
  estimateAmount: { color: '#fff', fontSize: 17, fontWeight: '800' },
  addItem: { minHeight: 43, borderRadius: 12, borderWidth: 1, borderColor: '#cfe2d6', backgroundColor: '#eef6f0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 17 },
  addItemText: { color: '#176849', fontSize: 13, fontWeight: '700' },
  notes: { minHeight: 88 },
  infoCard: { backgroundColor: '#fff8e9', borderWidth: 1, borderColor: '#f1e3be', borderRadius: 12, padding: 12, marginBottom: 13 },
  infoText: { color: '#7b6330', fontSize: 12, lineHeight: 18 },
  error: { color: '#b63e32', fontSize: 13, lineHeight: 19, marginBottom: 10 },
  submit: { minHeight: 50, borderRadius: 14, backgroundColor: '#147653', alignItems: 'center', justifyContent: 'center' },
  submitText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  accountHint: { color: '#94a098', fontSize: 11, textAlign: 'center', marginTop: 12 },
});
