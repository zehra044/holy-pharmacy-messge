import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatMoney, isPositive } from '../lib/money';
import type { Customer, CustomerPage } from '../lib/types';
import { useDebounce } from '../hooks/useDebounce';
import AppIcon from '../components/AppIcon';

const PAGE_SIZE = 20;

function dedupe(list: Customer[]): Customer[] {
  const seen = new Set<string>();
  return list.filter((c) => {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}

function CustomerRow({ customer }: { customer: Customer }) {
  const owes = isPositive(customer.balance);
  const credit = customer.balance.startsWith('-');

  return (
    <Pressable
      style={styles.row}
      onPress={() => router.push({ pathname: '/customer/[id]', params: { id: customer.id } })}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{customer.name.trim().charAt(0).toUpperCase()}</Text>
      </View>
      <View style={styles.rowInfo}>
        <Text style={styles.name}>{customer.name}</Text>
        <Text style={styles.phone}>{customer.phone}</Text>
      </View>
      <View style={styles.rowBalance}>
        <Text style={[styles.balance, owes && styles.balanceOwes, credit && styles.balanceCredit]}>
          {formatMoney(customer.balance)}
        </Text>
        {owes ? <Text style={styles.caption}>owes</Text> : null}
        {credit ? <Text style={styles.caption}>credit</Text> : null}
      </View>
      <View style={styles.rowChevron}>
        <AppIcon name="chevron" size={16} color="#a1aca4" />
      </View>
    </Pressable>
  );
}

export default function CustomersScreen() {
  const { user, logout } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [customerStatus, setCustomerStatus] = useState<'true' | 'false'>('true');
  const debouncedSearch = useDebounce(search.trim(), 400);
  const canManageCustomers = user?.role === 'OWNER' || user?.role === 'MANAGER';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestRequest = useRef(0);

  const loadPage = useCallback(
    async (pageToLoad: number, mode: 'replace' | 'append') => {
      const requestId = ++latestRequest.current;
      try {
        const params = new URLSearchParams({
          page: String(pageToLoad),
          limit: String(PAGE_SIZE),
          isActive: customerStatus,
        });
        if (debouncedSearch) params.set('search', debouncedSearch);

        const res = await api<CustomerPage>(`/api/customers?${params.toString()}`);
        if (requestId !== latestRequest.current) return;

        setTotal(res.total);
        setPage(res.page);
        setCustomers((prev) =>
          mode === 'replace' ? res.customers : dedupe([...prev, ...res.customers])
        );
        setError(null);
      } catch (err) {
        if (requestId !== latestRequest.current) return;
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      } finally {
        if (requestId === latestRequest.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [customerStatus, debouncedSearch]
  );

  useEffect(() => {
    setLoading(true);
    void loadPage(1, 'replace');
  }, [loadPage]);

  const loadRef = useRef(loadPage);
  loadRef.current = loadPage;
  const skipFirstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (skipFirstFocus.current) {
        skipFirstFocus.current = false;
        return;
      }
      void loadRef.current(1, 'replace');
    }, [])
  );

  function onRefresh() {
    setRefreshing(true);
    void loadPage(1, 'replace');
  }

  function onEndReached() {
    if (loading || refreshing || loadingMore) return;
    if (customers.length >= total) return;
    setLoadingMore(true);
    void loadPage(page + 1, 'append');
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerIntro}>
          <Pressable
            style={styles.iconButton}
            onPress={() => setMenuOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
          >
            <AppIcon name="menu" size={22} color="#173b2c" />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>HOLY PHARMACY</Text>
            <Text style={styles.title}>Customers</Text>
            <Text style={styles.sub}>Welcome back, {user?.fullName}</Text>
          </View>
        </View>
        <Pressable
          onPress={() => router.push('./new-customer')}
          style={styles.addButton}
          accessibilityRole="button"
          accessibilityLabel="Add customer"
        >
          <AppIcon name="add" size={22} color="#fff" />
          <Text style={styles.addButtonText}>Add</Text>
        </Pressable>
      </View>

      <View style={styles.searchWrap}>
        <AppIcon name="search" size={20} color="#89958d" />
        <TextInput
          style={styles.search}
          placeholder="Search customers by name or phone"
          placeholderTextColor="#98a49d"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {canManageCustomers ? (
        <View style={styles.statusTabs}>
          <Pressable
            style={[styles.statusTab, customerStatus === 'true' && styles.statusTabActive]}
            onPress={() => setCustomerStatus('true')}
            accessibilityRole="button"
            accessibilityState={{ selected: customerStatus === 'true' }}
          >
            <Text
              style={[
                styles.statusTabText,
                customerStatus === 'true' && styles.statusTabTextActive,
              ]}
            >
              Active
            </Text>
          </Pressable>
          <Pressable
            style={[styles.statusTab, customerStatus === 'false' && styles.statusTabActive]}
            onPress={() => setCustomerStatus('false')}
            accessibilityRole="button"
            accessibilityState={{ selected: customerStatus === 'false' }}
          >
            <Text
              style={[
                styles.statusTabText,
                customerStatus === 'false' && styles.statusTabTextActive,
              ]}
            >
              Inactive
            </Text>
          </Pressable>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              void loadPage(1, 'replace');
            }}
          >
            <Text style={styles.retry}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={customers}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => <CustomerRow customer={item} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <View style={styles.listHeading}>
              <Text style={styles.listTitle}>
                {customerStatus === 'true' ? 'Your accounts' : 'Inactive accounts'}
              </Text>
              <Text style={styles.count}>{total} {total === 1 ? 'customer' : 'customers'}</Text>
            </View>
          }
          ListFooterComponent={
            loadingMore ? <ActivityIndicator style={{ margin: 16 }} /> : undefined
          }
          ListEmptyComponent={
            !error ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>
                  {debouncedSearch
                    ? 'No matches found'
                    : customerStatus === 'false'
                      ? 'No inactive customers'
                      : 'Your customer list is ready'}
                </Text>
                <Text style={styles.empty}>
                  {debouncedSearch
                    ? 'Try another name or phone number.'
                    : customerStatus === 'false'
                      ? 'Deactivated customer accounts will appear here.'
                      : 'Add your first customer to start tracking balances and payments.'}
                </Text>
                {!debouncedSearch && customerStatus === 'true' ? (
                  <Pressable
                    onPress={() => router.push('./new-customer')}
                    style={styles.emptyButton}
                  >
                    <Text style={styles.emptyButtonText}>Add first customer</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : undefined
          }
          contentContainerStyle={{ paddingBottom: 32 }}
        />
      )}

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <View style={styles.menuOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close navigation menu"
          />
          <SafeAreaView style={styles.drawer} edges={['top', 'bottom']}>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrand}>
                <View style={styles.drawerBrandMark}>
                  <AppIcon name="home" size={21} color="#fff" />
                </View>
                <View>
                  <Text style={styles.drawerBrandName}>Holy Pharmacy</Text>
                  <Text style={styles.drawerBrandSub}>Accounts & payments</Text>
                </View>
              </View>
              <Pressable
                style={styles.closeButton}
                onPress={() => setMenuOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close menu"
              >
                <AppIcon name="close" size={19} color="#506158" />
              </Pressable>
            </View>

            <View style={styles.drawerUser}>
              <View style={styles.drawerAvatar}>
                <Text style={styles.drawerAvatarText}>
                  {user?.fullName.trim().charAt(0).toUpperCase() ?? 'U'}
                </Text>
              </View>
              <View style={styles.drawerUserInfo}>
                <Text style={styles.drawerUserName}>{user?.fullName}</Text>
                <Text style={styles.drawerUserRole}>{user?.role}</Text>
              </View>
            </View>

            <Text style={styles.menuLabel}>WORKSPACE</Text>
            <Pressable
              style={[styles.menuItem, styles.menuItemActive]}
              onPress={() => setMenuOpen(false)}
            >
              <AppIcon name="home" size={20} color="#147653" />
              <Text style={styles.menuItemTextActive}>Customers</Text>
            </Pressable>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/orders');
              }}
            >
              <AppIcon name="credit" size={20} color="#66766d" />
              <Text style={styles.menuItemText}>Customer orders</Text>
            </Pressable>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('/reminders');
              }}
            >
              <AppIcon name="reminders" size={20} color="#66766d" />
              <Text style={styles.menuItemText}>Reminders</Text>
            </Pressable>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                router.push('./new-customer');
              }}
            >
              <AppIcon name="add" size={20} color="#66766d" />
              <Text style={styles.menuItemText}>Add a customer</Text>
            </Pressable>

            <View style={styles.drawerSpacer} />
            <Pressable style={styles.signOutItem} onPress={logout}>
              <AppIcon name="signOut" size={19} color="#b3483d" />
              <Text style={styles.signOutItemText}>Sign out</Text>
            </Pressable>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 15,
  },
  headerIntro: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  headerCopy: { marginLeft: 12 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e8f2eb',
  },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, color: '#53856b' },
  title: { fontSize: 29, fontWeight: '800', color: '#13271e', marginTop: 4, letterSpacing: -0.5 },
  sub: { fontSize: 13, color: '#78857d', marginTop: 3 },
  addButton: {
    backgroundColor: '#147653',
    minWidth: 76,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addButtonText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e4eae5',
    borderRadius: 15,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingLeft: 13,
  },
  search: {
    flex: 1,
    paddingHorizontal: 11,
    paddingVertical: 13,
    fontSize: 16,
    color: '#182b21',
  },
  statusTabs: {
    flexDirection: 'row',
    backgroundColor: '#e9efea',
    borderRadius: 13,
    padding: 3,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  statusTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    borderRadius: 10,
  },
  statusTabActive: { backgroundColor: '#fff', shadowColor: '#183126', shadowOpacity: 0.06, shadowRadius: 3, elevation: 1 },
  statusTabText: { color: '#859188', fontSize: 13, fontWeight: '700' },
  statusTabTextActive: { color: '#176849' },
  listHeading: {
    marginHorizontal: 20,
    marginTop: 7,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listTitle: { color: '#24372d', fontSize: 16, fontWeight: '800' },
  count: { color: '#859188', fontSize: 12, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#edf0ed',
    shadowColor: '#14291d',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.035,
    shadowRadius: 6,
    elevation: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: '#e6f3eb',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: { color: '#147653', fontSize: 18, fontWeight: '800' },
  rowInfo: { flex: 1, paddingRight: 10 },
  name: { fontSize: 15, fontWeight: '700', color: '#1b3025' },
  phone: { fontSize: 13, color: '#859188', marginTop: 4 },
  rowBalance: { alignItems: 'flex-end' },
  balance: { fontSize: 15, fontWeight: '800', color: '#536158' },
  balanceOwes: { color: '#b84b3e' },
  balanceCredit: { color: '#147653' },
  caption: { fontSize: 11, color: '#9aa59e', marginTop: 3 },
  rowChevron: { marginLeft: 8 },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: 16,
    marginTop: 18,
    padding: 24,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#e8ede9',
  },
  emptyTitle: { color: '#23372c', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  empty: { textAlign: 'center', color: '#859188', marginTop: 8, fontSize: 14, lineHeight: 21 },
  emptyButton: {
    backgroundColor: '#147653',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    marginTop: 18,
  },
  emptyButtonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  errorBox: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fff1ef',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: { color: '#b63e32', flex: 1, paddingRight: 12 },
  retry: { color: '#b63e32', fontWeight: '700' },
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(11, 25, 18, 0.42)',
    flexDirection: 'row',
  },
  drawer: {
    width: 310,
    maxWidth: '84%',
    backgroundColor: '#fff',
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 22,
  },
  drawerBrand: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  drawerBrandMark: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#147653',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerBrandName: { color: '#1b3025', fontSize: 15, fontWeight: '800' },
  drawerBrandSub: { color: '#89958d', fontSize: 11, marginTop: 3 },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f2f5f2',
  },
  drawerUser: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f8f5',
    borderRadius: 16,
    padding: 13,
    marginBottom: 25,
  },
  drawerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#dceee2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerAvatarText: { color: '#147653', fontSize: 16, fontWeight: '800' },
  drawerUserInfo: { marginLeft: 11, flex: 1 },
  drawerUserName: { color: '#23372c', fontSize: 14, fontWeight: '700' },
  drawerUserRole: { color: '#87938b', fontSize: 11, marginTop: 3 },
  menuLabel: {
    color: '#9aa59e',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 9,
    marginLeft: 4,
  },
  menuItem: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 12,
    borderRadius: 13,
    marginBottom: 5,
  },
  menuItemActive: { backgroundColor: '#eaf4ed' },
  menuItemText: { color: '#5d6c63', fontSize: 14, fontWeight: '600' },
  menuItemTextActive: { color: '#176849', fontSize: 14, fontWeight: '800' },
  drawerSpacer: { flex: 1 },
  signOutItem: {
    borderTopWidth: 1,
    borderTopColor: '#edf0ed',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 12,
  },
  signOutItemText: { color: '#b3483d', fontSize: 14, fontWeight: '700' },
});