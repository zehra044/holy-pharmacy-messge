import { useCallback, useState } from 'react';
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
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import AppIcon from '../../components/AppIcon';
import { api, ApiError } from '../../lib/api';
import { formatMoney } from '../../lib/money';
import type { CustomerOrder } from '../../lib/types';

function estimatedTotal(items: CustomerOrder['items'], prices: Record<string, string>) {
  let milliCents = 0n;
  for (const item of items) {
    const priceText = prices[item.id]?.trim();
    if (!priceText || !/^\d+(\.\d{1,2})?$/.test(priceText)) return null;
    const quantityParts = item.quantity.split('.');
    const quantityMilli = BigInt(quantityParts[0]) * 1000n
      + BigInt((quantityParts[1] ?? '').padEnd(3, '0') || '0');
    const priceParts = priceText.split('.');
    const priceCents = BigInt(priceParts[0]) * 100n
      + BigInt((priceParts[1] ?? '').padEnd(2, '0') || '0');
    milliCents += quantityMilli * priceCents;
  }
  const cents = (milliCents + 500n) / 1000n;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

export default function EmployeeOrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [rejectionReason, setRejectionReason] = useState('');
  const [onCredit, setOnCredit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState('USD');

  const load = useCallback(async () => {
    setError(null);
    try {
      const orderResponse = await api<{ order: CustomerOrder }>(`/api/orders/${id}`);
      setOrder(orderResponse.order);
      setCurrency(orderResponse.order.business?.currency ?? 'USD');
      setPrices((previous) => {
        const next = { ...previous };
        orderResponse.order.items.forEach((item) => {
          next[item.id] = item.confirmedUnitPrice ?? item.expectedUnitPrice ?? next[item.id] ?? '';
        });
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load this order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const total = order ? estimatedTotal(order.items, prices) : null;

  async function runAction(path: string, method: 'PATCH' | 'POST', body?: unknown) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/orders/${id}/${path}`, { method, body });
      await load();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.details?.join('\n') ?? err.message
          : 'Could not update this order.'
      );
    } finally {
      setBusy(false);
    }
  }

  function priceBody() {
    return {
      items: order?.items.map((item) => ({
        id: item.id,
        confirmedUnitPrice: prices[item.id]?.trim(),
      })),
    };
  }

  function reject() {
    if (rejectionReason.trim().length < 5) {
      setError('Enter a rejection reason of at least 5 characters.');
      return;
    }
    Alert.alert('Reject this submission?', 'The customer will see your reason.', [
      { text: 'Keep reviewing', style: 'cancel' },
      {
        text: 'Reject',
        style: 'destructive',
        onPress: () => void runAction('review', 'PATCH', {
          action: 'REJECT',
          reason: rejectionReason.trim(),
        }),
      },
    ]);
  }

  function approveRequest() {
    if (!total || !order) {
      setError('Enter a valid confirmed unit price for every product.');
      return;
    }
    Alert.alert(
      'Approve with these prices?',
      `This confirms the prices and a total of ${formatMoney(total, currency === 'USD' ? '$' : `${currency} `)}. Approval does not confirm collection or change the customer balance.`,
      [
        { text: 'Review prices', style: 'cancel' },
        {
          text: 'Approve request',
          onPress: () => void runAction('review', 'PATCH', {
            action: 'APPROVE',
            ...priceBody(),
          }),
        },
      ]
    );
  }

  function confirmFulfill() {
    if (!total || !order) {
      setError('Enter a valid confirmed unit price for every product.');
      return;
    }
    Alert.alert(
      'Confirm actual collection?',
      onCredit
        ? `The customer collected these products on credit. A credit entry of ${formatMoney(total, currency === 'USD' ? '$' : `${currency} `)} will be posted to their balance.`
        : `The customer collected these products. No credit will be posted. Confirm total: ${formatMoney(total, currency === 'USD' ? '$' : `${currency} `)}.`,
      [
        { text: 'Review prices', style: 'cancel' },
        { text: 'Confirm collection', onPress: () => void runAction('fulfill', 'PATCH', { ...priceBody(), onCredit }) },
      ]
    );
  }

  function confirmTaken() {
    if (!total || !order) {
      setError('Enter a valid confirmed unit price for every product.');
      return;
    }
    Alert.alert(
      'Verify products taken?',
      `Confirm the products and post a credit of ${formatMoney(total, currency === 'USD' ? '$' : `${currency} `)} to the customer balance?`,
      [
        { text: 'Review prices', style: 'cancel' },
        { text: 'Confirm and post credit', onPress: () => void runAction('confirm-taken', 'POST', priceBody()) },
      ]
    );
  }

  if (loading) {
    return <SafeAreaView style={styles.safe}><ActivityIndicator style={{ marginTop: 40 }} color="#147653" /></SafeAreaView>;
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable style={styles.backButton} onPress={() => router.back()}><AppIcon name="back" size={20} color="#4169e1" /></Pressable>
          <Text style={styles.headerTitle}>Order details</Text>
        </View>
        <View style={styles.center}><Text style={styles.error}>{error ?? 'Order not found.'}</Text></View>
      </SafeAreaView>
    );
  }

  const isRequest = order.type === 'REQUEST';
  const needsReview = order.status === 'SUBMITTED';
  const underReview = order.status === 'UNDER_REVIEW';
  const currencySymbol = currency === 'USD' ? '$' : `${currency} `;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityRole="button">
          <AppIcon name="back" size={20} color="#4169e1" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{order.invoiceNumber ? 'CUSTOMER INVOICE' : 'CUSTOMER ORDER'}</Text>
          <Text style={styles.headerTitle}>{order.customer?.name ?? 'Order details'}</Text>
        </View>
        <Text style={styles.status}>{order.status.replaceAll('_', ' ')}</Text>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.metaCard}>
            <Text style={styles.metaType}>{isRequest ? 'Product request' : 'Products already taken'}</Text>
            <Text style={styles.muted}>{order.customer?.phone}</Text>
            {order.invoiceNumber ? <Text style={styles.invoiceNumber}>Invoice {order.invoiceNumber}</Text> : null}
            <Text style={styles.muted}>Submitted {new Date(order.submittedAt).toLocaleString()}</Text>
            {order.collectionDate ? <Text style={styles.muted}>Collection date: {new Date(`${order.collectionDate.slice(0, 10)}T00:00:00`).toLocaleDateString()}</Text> : null}
            {order.notes ? <Text style={styles.notes}>{order.notes}</Text> : null}
            {order.rejectionReason ? <Text style={styles.rejection}>Rejection reason: {order.rejectionReason}</Text> : null}
          </View>

          <Text style={styles.sectionTitle}>
            {order.invoiceNumber ? 'Invoice items and prices' : 'Products and confirmed prices'}
          </Text>
          {order.items.map((item) => (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemHeading}>
                <Text style={styles.productName}>{item.productName}</Text>
                <Text style={styles.quantity}>× {item.quantity}</Text>
              </View>
              <Text style={styles.muted}>
                {order.invoiceNumber ? 'Invoice price: ' : 'Expected: '}
                {item.expectedUnitPrice ? formatMoney(item.expectedUnitPrice, currencySymbol) : 'Not provided'}
              </Text>
              <Text style={styles.priceLabel}>Confirmed unit price</Text>
              <TextInput
                style={styles.priceInput}
                value={prices[item.id] ?? ''}
                onChangeText={(value) => setPrices((current) => ({ ...current, [item.id]: value }))}
                keyboardType="decimal-pad"
                placeholder="0.00"
                editable={(underReview && isRequest) || (underReview && !isRequest) || order.status === 'APPROVED'}
              />
            </View>
          ))}

          {underReview && isRequest || order.status === 'APPROVED' ? (
            <View style={styles.creditChoice}>
              <Pressable
                style={[styles.checkbox, onCredit && styles.checkboxActive]}
                onPress={() => setOnCredit((value) => !value)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: onCredit }}
              >
                {onCredit ? <Text style={styles.checkmark}>✓</Text> : null}
              </Pressable>
              <Text style={styles.creditChoiceText}>Record the collection as credit (adds the final total to the customer balance)</Text>
            </View>
          ) : null}

          {total ? (
            <View style={styles.totalCard}>
              <Text style={styles.totalLabel}>
                {order.invoiceNumber ? 'Invoice total posted to balance' : 'Estimated confirmed total'}
              </Text>
              <Text style={styles.totalAmount}>{formatMoney(total, currencySymbol)}</Text>
              <Text style={styles.totalHint}>The server validates and records the final amount.</Text>
            </View>
          ) : null}

          {order.status === 'UNDER_REVIEW' ? (
            <>
              <Text style={styles.label}>Rejection reason (required to reject)</Text>
              <TextInput
                style={[styles.priceInput, styles.reasonInput]}
                value={rejectionReason}
                onChangeText={setRejectionReason}
                placeholder="Explain what needs to be corrected"
                maxLength={255}
                multiline
                textAlignVertical="top"
              />
            </>
          ) : null}

          {needsReview ? (
            <ActionButton label="Start review" busy={busy} onPress={() => void runAction('review', 'PATCH', { action: 'START_REVIEW' })} />
          ) : null}
          {underReview && isRequest ? (
            <>
              <ActionButton label="Approve with confirmed prices" busy={busy} onPress={approveRequest} />
              <ActionButton label="Reject request" busy={busy} destructive onPress={reject} />
            </>
          ) : null}
          {underReview && !isRequest ? (
            <>
              <ActionButton label="Confirm products taken" busy={busy} onPress={confirmTaken} />
              <ActionButton label="Reject record" busy={busy} destructive onPress={reject} />
            </>
          ) : null}
          {order.status === 'APPROVED' ? (
            <ActionButton label="Confirm actual collection" busy={busy} onPress={confirmFulfill} />
          ) : null}
          {order.creditEntry ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoText}>
                Ledger entry {order.creditEntry.status.toLowerCase()}: {formatMoney(order.creditEntry.amount, currencySymbol)}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ActionButton({
  label,
  busy,
  destructive = false,
  onPress,
}: {
  label: string;
  busy: boolean;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.actionButton, destructive && styles.actionDestructive]} onPress={onPress} disabled={busy}>
      {busy ? <ActivityIndicator color={destructive ? '#b3483d' : '#fff'} /> : (
        <Text style={[styles.actionText, destructive && styles.actionDestructiveText]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  flex: { flex: 1 },
  header: { minHeight: 65, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 11, backgroundColor: '#f9fbf9', borderBottomWidth: 1, borderBottomColor: '#e9eeea' },
  backButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#eef2ff', alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#628471', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  headerTitle: { color: '#25382d', fontSize: 16, fontWeight: '800', marginTop: 2 },
  status: { color: '#4169e1', backgroundColor: '#eef2ff', textTransform: 'capitalize', borderRadius: 9, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 6, fontSize: 10, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  metaCard: { backgroundColor: '#fff', borderRadius: 15, borderWidth: 1, borderColor: '#e8ede9', padding: 14 },
  metaType: { color: '#24372d', fontSize: 15, fontWeight: '800', marginBottom: 3 },
  invoiceNumber: { color: '#4169e1', fontSize: 12, fontWeight: '700', marginTop: 6 },
  muted: { color: '#87938b', fontSize: 12, lineHeight: 18, marginTop: 3 },
  notes: { color: '#506158', fontSize: 13, lineHeight: 19, borderTopWidth: 1, borderTopColor: '#edf0ed', paddingTop: 10, marginTop: 10 },
  rejection: { color: '#b3483d', fontSize: 12, marginTop: 8 },
  sectionTitle: { color: '#24372d', fontSize: 15, fontWeight: '800', marginTop: 19, marginBottom: 8 },
  itemCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 14, padding: 13, marginBottom: 8 },
  itemHeading: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  productName: { flex: 1, color: '#24372d', fontSize: 14, fontWeight: '700' },
  quantity: { color: '#4169e1', fontSize: 13, fontWeight: '800' },
  priceLabel: { color: '#32463a', fontSize: 11, fontWeight: '700', marginTop: 10, marginBottom: 5 },
  priceInput: { borderWidth: 1, borderColor: '#e2e8e3', backgroundColor: '#f8faf8', borderRadius: 11, paddingHorizontal: 11, paddingVertical: 10, color: '#1d3025', fontSize: 14 },
  reasonInput: { minHeight: 74, marginBottom: 12 },
  creditChoice: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: '#fff', borderRadius: 13, borderWidth: 1, borderColor: '#e8ede9', padding: 12, marginTop: 6 },
  checkbox: { width: 23, height: 23, borderWidth: 1, borderColor: '#9aaba0', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  checkboxActive: { backgroundColor: '#4169e1', borderColor: '#4169e1' },
  checkmark: { color: '#fff', fontWeight: '800', fontSize: 15 },
  creditChoiceText: { flex: 1, color: '#42564a', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  totalCard: { backgroundColor: '#173d2e', padding: 15, borderRadius: 14, marginTop: 11, marginBottom: 11 },
  totalLabel: { color: '#d2e4d8', fontSize: 12, fontWeight: '600' },
  totalAmount: { color: '#fff', fontSize: 23, fontWeight: '800', marginTop: 4 },
  totalHint: { color: '#b8d8c5', fontSize: 10, marginTop: 4 },
  label: { color: '#32463a', fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  actionButton: { minHeight: 48, borderRadius: 13, backgroundColor: '#147653', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  actionText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  actionDestructive: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#f0d9d6' },
  actionDestructiveText: { color: '#b3483d' },
  infoCard: { backgroundColor: '#fff8e9', borderColor: '#f1e3be', borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 13 },
  infoText: { color: '#7b6330', fontSize: 12, lineHeight: 18 },
  error: { color: '#b63e32', fontSize: 13, lineHeight: 18, marginBottom: 10 },
});
