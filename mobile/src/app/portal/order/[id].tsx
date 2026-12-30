import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import AppIcon from '../../../components/AppIcon';
import { api, ApiError } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatMoney } from '../../../lib/money';
import { calculateExpectedOrderTotal, calculateLineAmount } from '../../../lib/order-money';
import type { CustomerOrder } from '../../../lib/types';

function dateLabel(value: string | null) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function CustomerOrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { customerAccount } = useAuth();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currency = customerAccount?.business.currency ?? 'USD';
  const symbol = currency === 'USD' ? '$' : `${currency} `;
  const expectedTotal = order ? calculateExpectedOrderTotal(order.items) : null;
  const shownTotal = order?.totalAmount ?? expectedTotal;

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api<{ order: CustomerOrder }>(`/api/orders/${id}`);
      setOrder(result.order);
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

  async function cancelOrder() {
    if (!order || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ order: CustomerOrder }>(`/api/orders/${order.id}/cancel`, {
        method: 'PATCH',
      });
      setOrder(result.order);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel this order.');
    } finally {
      setBusy(false);
    }
  }

  function confirmCancel() {
    Alert.alert(
      'Cancel this submission?',
      'Only an unapproved order can be cancelled.',
      [
        { text: 'Keep order', style: 'cancel' },
        { text: 'Cancel order', style: 'destructive', onPress: () => void cancelOrder() },
      ]
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityRole="button">
          <AppIcon name="back" size={20} color="#4169e1" />
        </Pressable>
        <Text style={styles.headerTitle}>Order details</Text>
      </View>
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color="#147653" />
      ) : !order ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error ?? 'Order not found.'}</Text>
          <Pressable onPress={() => void load()}><Text style={styles.retry}>Try again</Text></Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.summaryCard}>
            <Text style={styles.eyebrow}>{order.type === 'REQUEST' ? 'PRODUCT REQUEST' : 'PRODUCTS TAKEN RECORD'}</Text>
            <Text style={styles.title}>{order.status.replaceAll('_', ' ')}</Text>
            <Text style={styles.muted}>Submitted {dateLabel(order.submittedAt)}</Text>
            {order.collectionDate ? <Text style={styles.muted}>Collected {dateLabel(order.collectionDate)}</Text> : null}
            {order.invoiceNumber ? <Text style={styles.invoiceNumber}>Invoice {order.invoiceNumber}</Text> : null}
            {shownTotal ? (
              <View style={styles.totalRow}>
                <View>
                  <Text style={styles.totalLabel}>
                    {order.invoiceNumber
                      ? 'Invoice total'
                      : order.totalAmount ? 'Confirmed total' : 'Estimated total'}
                  </Text>
                  {!order.totalAmount ? <Text style={styles.totalHint}>Awaiting pharmacy confirmation</Text> : null}
                </View>
                <Text style={styles.totalAmount}>
                  {formatMoney(shownTotal, symbol)}
                </Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.sectionTitle}>Products</Text>
          {order.items.map((item) => {
            const unitPrice = item.confirmedUnitPrice ?? item.expectedUnitPrice;
            const lineAmount = calculateLineAmount(item.quantity, unitPrice);
            return (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemHeading}>
                <Text style={styles.itemName}>{item.productName}</Text>
                <Text style={styles.quantity}>× {item.quantity}</Text>
              </View>
              <View style={styles.itemAmountRow}>
                <Text style={styles.itemAmountLabel}>
                  {order.invoiceNumber
                    ? 'Invoice unit price'
                    : item.confirmedUnitPrice ? 'Confirmed unit price' : 'Submitted unit price'}
                </Text>
                <Text style={styles.itemAmountValue}>
                  {item.confirmedUnitPrice
                    ? formatMoney(item.confirmedUnitPrice, symbol)
                    : item.expectedUnitPrice
                      ? formatMoney(item.expectedUnitPrice, symbol)
                      : 'Awaiting review'}
                </Text>
              </View>
              <View style={styles.itemAmountRow}>
                <Text style={styles.itemAmountLabel}>
                  {order.invoiceNumber
                    ? 'Invoice item amount'
                    : item.confirmedUnitPrice ? 'Confirmed item amount' : 'Estimated item amount'}
                </Text>
                <Text style={styles.itemAmountValue}>
                  {lineAmount ? formatMoney(lineAmount, symbol) : '—'}
                </Text>
              </View>
              {item.notes ? <Text style={styles.muted}>{item.notes}</Text> : null}
            </View>
            );
          })}
          {order.notes ? (
            <>
              <Text style={styles.sectionTitle}>Your notes</Text>
              <View style={styles.itemCard}><Text style={styles.bodyText}>{order.notes}</Text></View>
            </>
          ) : null}
          {order.rejectionReason ? (
            <View style={styles.rejectionCard}>
              <Text style={styles.rejectionTitle}>Employee response</Text>
              <Text style={styles.rejectionText}>{order.rejectionReason}</Text>
            </View>
          ) : null}

          {order.creditEntry ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoText}>
                {order.creditEntry.status === 'POSTED'
                  ? `A confirmed credit of ${formatMoney(order.creditEntry.amount, symbol)} is included in your balance.`
                  : 'The credit for this order has been reversed and does not count toward your balance.'}
              </Text>
            </View>
          ) : order.status === 'FULFILLED' ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoText}>Collection is confirmed. No credit was added because it was not recorded as collected on credit.</Text>
            </View>
          ) : order.status === 'APPROVED' ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoText}>Approved does not mean collected. This order will not affect your balance until collection is confirmed.</Text>
            </View>
          ) : order.status === 'SUBMITTED' || order.status === 'UNDER_REVIEW' ? (
            <View style={styles.infoCard}>
              <Text style={styles.infoText}>This submission is awaiting review. It has not been approved and does not affect your balance.</Text>
            </View>
          ) : null}

          {['SUBMITTED', 'UNDER_REVIEW'].includes(order.status) ? (
            <Pressable style={styles.cancelButton} onPress={confirmCancel} disabled={busy}>
              {busy ? <ActivityIndicator color="#b3483d" /> : <Text style={styles.cancelText}>Cancel submission</Text>}
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, gap: 12, backgroundColor: '#f9fbf9', borderBottomWidth: 1, borderBottomColor: '#e9eeea' },
  backButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#eef2ff', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#25382d', fontSize: 16, fontWeight: '800' },
  content: { padding: 16, paddingBottom: 35 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  summaryCard: { backgroundColor: '#173d2e', padding: 19, borderRadius: 19 },
  eyebrow: { color: '#b8d8c5', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 7, marginBottom: 8, textTransform: 'capitalize' },
  muted: { color: '#87938b', fontSize: 12, lineHeight: 18, marginTop: 3 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#ffffff30', paddingTop: 13, marginTop: 15 },
  totalLabel: { color: '#d2e4d8', fontSize: 13, fontWeight: '600' },
  totalHint: { color: '#b8d8c5', fontSize: 10, marginTop: 3 },
  totalAmount: { color: '#fff', fontSize: 16, fontWeight: '800' },
  invoiceNumber: { color: '#d2e4d8', fontSize: 12, fontWeight: '700', marginTop: 7 },
  sectionTitle: { color: '#24372d', fontSize: 15, fontWeight: '800', marginTop: 19, marginBottom: 8 },
  itemCard: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e8ede9', padding: 14, marginBottom: 8 },
  itemHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  itemName: { color: '#25382d', fontSize: 14, fontWeight: '700', flex: 1 },
  quantity: { color: '#4169e1', fontSize: 13, fontWeight: '800' },
  itemAmountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 },
  itemAmountLabel: { color: '#78857d', fontSize: 11 },
  itemAmountValue: { color: '#3e5548', fontSize: 12, fontWeight: '700' },
  bodyText: { color: '#65736b', fontSize: 13, lineHeight: 19 },
  infoCard: { backgroundColor: '#fff8e9', borderColor: '#f1e3be', borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 },
  infoText: { color: '#7b6330', fontSize: 12, lineHeight: 18 },
  rejectionCard: { backgroundColor: '#fff1ef', borderRadius: 12, padding: 13, marginTop: 12 },
  rejectionTitle: { color: '#a53f34', fontSize: 13, fontWeight: '800', marginBottom: 5 },
  rejectionText: { color: '#8c514b', fontSize: 12, lineHeight: 18 },
  cancelButton: { minHeight: 48, backgroundColor: '#fff', borderWidth: 1, borderColor: '#f0d9d6', borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 17 },
  cancelText: { color: '#b3483d', fontSize: 13, fontWeight: '700' },
  error: { color: '#b63e32', fontSize: 13, textAlign: 'center' },
  retry: { color: '#147653', fontWeight: '700' },
});
