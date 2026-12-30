import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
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
import { formatDateDisplay } from '../../../lib/date';
import { calculateLineAmount } from '../../../lib/order-money';
import type { CustomerWorkspaceInvoice } from '../../../lib/types';

function dateLabel(value: string | null) {
  if (!value) return '—';
  return formatDateDisplay(value);
}

export default function CustomerOrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { customerWorkspace } = useAuth();
  const [invoice, setInvoice] = useState<CustomerWorkspaceInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currency = customerWorkspace?.currency ?? 'USD';
  const symbol = currency === 'USD' ? '$' : `${currency} `;

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api<{ invoice: CustomerWorkspaceInvoice }>(
        `/api/customer-portal/invoices/${id}`
      );
      setInvoice(result.invoice);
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

  const isHistoricalCredit = Boolean(invoice && !invoice.invoiceNumber && invoice.items.length === 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityRole="button">
          <AppIcon name="back" size={20} color="#4169e1" />
        </Pressable>
        <Text style={styles.headerTitle}>Invoice details</Text>
      </View>
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color="#147653" />
      ) : !invoice ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error ?? 'Invoice not found.'}</Text>
          <Pressable onPress={() => void load()}><Text style={styles.retry}>Try again</Text></Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.summaryCard}>
            <Text style={styles.eyebrow}>
              {isHistoricalCredit
                ? invoice.status === 'POSTED' ? 'HISTORICAL CREDIT' : 'REVERSED HISTORICAL CREDIT'
                : invoice.status === 'POSTED' ? 'RECORDED PURCHASE' : 'REVERSED PURCHASE'}
            </Text>
            <Text style={styles.title}>{isHistoricalCredit ? 'Historical credit' : 'Invoice details'}</Text>
            <Text style={styles.muted}>
              {isHistoricalCredit ? 'Recorded' : 'Received'} {dateLabel(invoice.collectionDate)}
            </Text>
            {invoice.invoiceNumber ? <Text style={styles.invoiceNumber}>Invoice {invoice.invoiceNumber}</Text> : null}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{isHistoricalCredit ? 'Credit amount' : 'Order total'}</Text>
              <Text style={styles.totalAmount}>{formatMoney(invoice.amount, symbol)}</Text>
            </View>
          </View>

          {invoice.items.length > 0 ? <Text style={styles.sectionTitle}>Items</Text> : null}
          {invoice.items.map((item) => {
            const lineAmount = calculateLineAmount(item.quantity, item.unitPrice);
            return (
              <View key={item.id} style={styles.itemCard}>
                <View style={styles.itemHeading}>
                  <Text style={styles.itemName}>{item.productName}</Text>
                  <Text style={styles.quantity}>× {item.quantity}</Text>
                </View>
                <View style={styles.itemAmountRow}>
                  <Text style={styles.itemAmountLabel}>Unit price</Text>
                  <Text style={styles.itemAmountValue}>
                    {item.unitPrice ? formatMoney(item.unitPrice, symbol) : '—'}
                  </Text>
                </View>
                <View style={styles.itemAmountRow}>
                  <Text style={styles.itemAmountLabel}>Item total</Text>
                  <Text style={styles.itemAmountValue}>
                    {lineAmount ? formatMoney(lineAmount, symbol) : '—'}
                  </Text>
                </View>
                {item.notes ? <Text style={styles.muted}>{item.notes}</Text> : null}
              </View>
            );
          })}
          {invoice.notes ? (
            <>
              <Text style={styles.sectionTitle}>{isHistoricalCredit ? 'Original description' : 'Your notes'}</Text>
              <View style={styles.itemCard}><Text style={styles.bodyText}>{invoice.notes}</Text></View>
            </>
          ) : null}
          <View style={styles.infoCard}>
            <Text style={styles.infoText}>
              {isHistoricalCredit
                ? invoice.status === 'POSTED'
                  ? 'This credit was copied from your previous portal history. Product details were not available.'
                  : 'This historical credit was reversed and does not count toward your balance.'
                : invoice.status === 'POSTED'
                  ? 'This purchase is included in your customer balance.'
                  : 'This purchase has been reversed and does not count toward your balance.'}
            </Text>
          </View>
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
  error: { color: '#b63e32', fontSize: 13, textAlign: 'center' },
  retry: { color: '#147653', fontWeight: '700' },
});
