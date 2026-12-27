import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import AppIcon from '../components/AppIcon';
import { api, ApiError } from '../lib/api';
import type { CustomerOrder, OrderStatus } from '../lib/types';

const FILTERS: { id: 'ALL' | OrderStatus; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'SUBMITTED', label: 'New' },
  { id: 'UNDER_REVIEW', label: 'Reviewing' },
  { id: 'APPROVED', label: 'Awaiting collection' },
];

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function EmployeeOrdersScreen() {
  const [filter, setFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const query = filter === 'ALL' ? '' : `&status=${filter}`;
      const result = await api<{ orders: CustomerOrder[] }>(`/api/orders?limit=100&page=1${query}`);
      setOrders(result.orders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load orders.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} accessibilityRole="button">
          <AppIcon name="back" size={20} color="#1e3b2d" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>CUSTOMER PORTAL</Text>
          <Text style={styles.title}>Orders</Text>
        </View>
        <Text style={styles.count}>{orders.length}</Text>
      </View>
      <FlatList
        data={orders}
        keyExtractor={(order) => order.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
        ListHeaderComponent={
          <View style={styles.filters}>
            {FILTERS.map((option) => (
              <Pressable
                key={option.id}
                style={[styles.filter, filter === option.id && styles.filterActive]}
                onPress={() => {
                  setLoading(true);
                  setFilter(option.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: filter === option.id }}
              >
                <Text style={[styles.filterText, filter === option.id && styles.filterTextActive]}>
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => router.push({ pathname: '/employee-order/[id]', params: { id: item.id } })}
            accessibilityRole="button"
          >
            <View style={styles.cardHeading}>
              <Text style={styles.customerName}>{item.customer?.name ?? 'Customer'}</Text>
              <Text style={styles.status}>{item.status.replaceAll('_', ' ')}</Text>
            </View>
            <Text style={styles.type}>{item.type === 'REQUEST' ? 'Product request' : 'Products already taken'}</Text>
            <Text style={styles.muted}>
              {dateLabel(item.submittedAt)} · {item.items.length} {item.items.length === 1 ? 'product' : 'products'}
            </Text>
            <Text style={styles.products} numberOfLines={2}>
              {item.items.map((product) => `${product.productName} × ${product.quantity}`).join(' · ')}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.emptyCard}>
              {error ? (
                <>
                  <Text style={styles.errorText}>{error}</Text>
                  <Pressable onPress={() => { setLoading(true); void load(); }}><Text style={styles.retry}>Retry</Text></Pressable>
                </>
              ) : <Text style={styles.emptyText}>No orders match this filter.</Text>}
            </View>
          )
        }
        ListFooterComponent={loading ? <ActivityIndicator style={{ marginTop: 25 }} color="#147653" /> : undefined}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  header: { minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, gap: 12, backgroundColor: '#f9fbf9', borderBottomWidth: 1, borderBottomColor: '#e9eeea' },
  backButton: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#e8f2eb', alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#628471', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#25382d', fontSize: 18, fontWeight: '800', marginTop: 2 },
  count: { color: '#176849', backgroundColor: '#e8f2eb', borderRadius: 12, overflow: 'hidden', paddingHorizontal: 11, paddingVertical: 7, fontSize: 12, fontWeight: '800' },
  list: { paddingHorizontal: 15, paddingBottom: 30 },
  filters: { flexDirection: 'row', gap: 7, paddingVertical: 13 },
  filter: { paddingHorizontal: 11, minHeight: 35, justifyContent: 'center', backgroundColor: '#e9efea', borderRadius: 11 },
  filterActive: { backgroundColor: '#147653' },
  filterText: { color: '#65736b', fontSize: 11, fontWeight: '700' },
  filterTextActive: { color: '#fff' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 15, padding: 14, marginBottom: 9 },
  cardHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  customerName: { color: '#23372c', fontSize: 15, fontWeight: '800', flex: 1 },
  status: { color: '#176849', fontSize: 10, fontWeight: '700', textTransform: 'capitalize', backgroundColor: '#e8f2eb', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5 },
  type: { color: '#42564a', fontSize: 12, fontWeight: '700', marginTop: 8 },
  muted: { color: '#87938b', fontSize: 11, marginTop: 4 },
  products: { color: '#64736a', fontSize: 12, lineHeight: 18, marginTop: 8 },
  emptyCard: { backgroundColor: '#fff', borderRadius: 14, padding: 18, alignItems: 'center', gap: 8 },
  emptyText: { color: '#87938b', fontSize: 13, textAlign: 'center' },
  errorText: { color: '#b63e32', fontSize: 13, textAlign: 'center' },
  retry: { color: '#147653', fontSize: 13, fontWeight: '700' },
});
