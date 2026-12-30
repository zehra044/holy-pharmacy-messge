import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import AppIcon from '../../components/AppIcon';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatMoney, isPositive } from '../../lib/money';
import { calculateExpectedOrderTotal } from '../../lib/order-money';
import type { Balance, CustomerOrder, OrderType } from '../../lib/types';

type Tab = 'HOME' | 'RECORDS' | 'PAYMENTS' | 'PROFILE';
type PortalSummary = {
  balance: Balance;
  payments: {
    id: string;
    amount: string;
    method: string;
    paymentDate: string;
    status: 'POSTED' | 'REVERSED';
    reversalReason: string | null;
    createdBy: { fullName: string };
  }[];
  credits: {
    id: string;
    amount: string;
    description: string | null;
    entryDate: string;
    status: 'POSTED' | 'REVERSED';
    reversalReason: string | null;
    createdBy: { fullName: string };
  }[];
};

type PortalProfile = {
  customer: { id: string; name: string; phone: string } | null;
  business: { name: string; currency: string } | null;
};

const MENU_ITEMS: { id: Tab; label: string; tabLabel: string; icon: 'home' | 'credit' | 'archive' | 'payments' | 'person' }[] = [
  { id: 'HOME', label: 'Overview', tabLabel: 'Home', icon: 'home' },
  { id: 'RECORDS', label: 'Supplier invoices', tabLabel: 'Invoices', icon: 'archive' },
  { id: 'PAYMENTS', label: 'Payments', tabLabel: 'Payments', icon: 'payments' },
  { id: 'PROFILE', label: 'My profile', tabLabel: 'Profile', icon: 'person' },
];

function statusLabel(status: CustomerOrder['status']) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function displayDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function amountPrefix(currency: string) {
  return currency === 'USD' ? '$' : `${currency} `;
}

function orderTitle(type: OrderType) {
  return type === 'REQUEST' ? 'Product request' : 'Products taken';
}

function OrderCard({ order, currency }: { order: CustomerOrder; currency: string }) {
  const expectedTotal = calculateExpectedOrderTotal(order.items);
  const shownTotal = order.totalAmount ?? expectedTotal;
  return (
    <Pressable
      style={styles.orderCard}
      onPress={() => router.push({ pathname: '/portal/order/[id]', params: { id: order.id } })}
      accessibilityRole="button"
    >
      <View style={styles.orderHeader}>
        <Text style={styles.orderTitle}>{orderTitle(order.type)}</Text>
        <Text style={styles.status}>{statusLabel(order.status)}</Text>
      </View>
      <Text style={styles.muted}>
        {displayDate(order.submittedAt)} · {order.items.length} {order.items.length === 1 ? 'product' : 'products'}
      </Text>
      {order.invoiceNumber ? (
        <Text style={styles.invoiceNumber}>Invoice {order.invoiceNumber}</Text>
      ) : null}
      {shownTotal ? (
        <Text style={styles.orderTotal}>
          {order.invoiceNumber
            ? 'Invoice total'
            : order.totalAmount ? 'Confirmed total' : 'Estimated total'}: {formatMoney(shownTotal, amountPrefix(currency))}
        </Text>
      ) : null}
      {order.status === 'REJECTED' && order.rejectionReason ? (
        <Text style={styles.rejection}>Reason: {order.rejectionReason}</Text>
      ) : null}
    </Pressable>
  );
}

export default function CustomerPortalScreen() {
  const { customerAccount, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('HOME');
  const [summary, setSummary] = useState<PortalSummary | null>(null);
  const [profile, setProfile] = useState<PortalProfile | null>(null);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [summaryResponse, profileResponse, orderResponse] = await Promise.all([
        api<PortalSummary>('/api/customer-portal/summary'),
        api<PortalProfile>('/api/customer-portal/profile'),
        api<{ orders: CustomerOrder[] }>('/api/orders?limit=100&page=1'),
      ]);
      setSummary(summaryResponse);
      setProfile(profileResponse);
      setOrders(orderResponse.orders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your account.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const currency = summary?.balance.currency ?? customerAccount?.business.currency ?? 'USD';
  const prefix = amountPrefix(currency);
  const customerName = profile?.customer?.name ?? customerAccount?.customer.name ?? 'Customer';
  const businessName = profile?.business?.name ?? customerAccount?.business.name ?? 'Holy Pharmacy';
  const records = orders.filter((order) => order.type === 'ALREADY_TAKEN');
  const pendingCount = orders.filter((order) =>
    ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(order.status)
  ).length;

  function renderHome() {
    if (!summary) return null;
    const outstanding = isPositive(summary.balance.balance);
    return (
      <>
        <View style={styles.balanceCard}>
          <Text style={styles.cardEyebrow}>OUTSTANDING BALANCE</Text>
          <Text style={[styles.balance, !outstanding && styles.balanceSettled]}>
            {formatMoney(summary.balance.balance, prefix)}
          </Text>
          <Text style={styles.balanceHint}>
            {outstanding ? 'This is your current amount due.' : 'Your account has no outstanding amount due.'}
          </Text>
          <View style={styles.balanceTotals}>
            <Text style={styles.balanceTotalText}>
              Credit {formatMoney(summary.balance.totalCredit, prefix)}
            </Text>
            <Text style={styles.balanceTotalText}>
              Paid {formatMoney(summary.balance.totalPayments, prefix)}
            </Text>
          </View>
        </View>

        <View style={styles.quickActions}>
          <Pressable style={styles.primaryAction} onPress={() => router.push('/portal/new-invoice')}>
            <AppIcon name="add" color="#fff" size={19} />
            <Text style={styles.actionText}>Record supplier invoice</Text>
          </Pressable>
          <Pressable style={styles.secondaryAction} onPress={() => router.push('/portal/new-payment')}>
            <AppIcon name="payments" color="#4169e1" size={19} />
            <Text style={styles.secondaryActionText}>Record cash payment</Text>
          </Pressable>
        </View>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Your activity</Text>
          <Text style={styles.muted}>{pendingCount} pending</Text>
        </View>
        {orders.slice(0, 4).map((order) => (
          <OrderCard key={order.id} order={order} currency={currency} />
        ))}
        {orders.length === 0 ? (
          <Text style={styles.emptyText}>Your supplier invoices will appear here.</Text>
        ) : null}
        <Text style={styles.sectionTitle}>Recent supplier invoices</Text>
        {records.slice(0, 3).map((order) => (
          <OrderCard key={order.id} order={order} currency={currency} />
        ))}
      </>
    );
  }

  function renderOrders(items: CustomerOrder[]) {
    return items.length ? (
      items.map((order) => <OrderCard key={order.id} order={order} currency={currency} />)
    ) : (
      <Text style={styles.emptyText}>Nothing to show yet.</Text>
    );
  }

  function renderPayments() {
    return (
      <>
        <Pressable style={styles.primaryAction} onPress={() => router.push('/portal/new-payment')}>
          <AppIcon name="payments" color="#fff" size={19} />
          <Text style={styles.actionText}>Record cash payment</Text>
        </Pressable>
        {!summary?.payments.length ? (
          <Text style={styles.emptyText}>No payments recorded yet.</Text>
        ) : summary.payments.map((payment) => (
          <View key={payment.id} style={styles.historyCard}>
            <View style={styles.orderHeader}>
              <Text style={styles.orderTitle}>{payment.method.replaceAll('_', ' ')}</Text>
              <Text style={[styles.historyAmount, payment.status === 'REVERSED' && styles.reversedAmount]}>
                {formatMoney(payment.amount, prefix)}
              </Text>
            </View>
            <Text style={styles.muted}>{displayDate(payment.paymentDate)} · {payment.status.toLowerCase()}</Text>
            <Text style={styles.muted}>Recorded by {payment.createdBy.fullName}</Text>
            {payment.reversalReason ? (
              <Text style={styles.rejection}>Reversal: {payment.reversalReason}</Text>
            ) : null}
          </View>
        ))}
      </>
    );
  }

  function renderProfile() {
    return (
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{customerName.trim().charAt(0).toUpperCase()}</Text>
        </View>
        <Text style={styles.profileName}>{customerName}</Text>
        <Text style={styles.muted}>{profile?.customer?.phone ?? customerAccount?.customer.phone}</Text>
        <View style={styles.profileDivider} />
        <Text style={styles.profileLabel}>Business</Text>
        <Text style={styles.profileValue}>{profile?.business?.name ?? customerAccount?.business.name}</Text>
        <Text style={styles.profileLabel}>Account currency</Text>
        <Text style={styles.profileValue}>{currency}</Text>
      </View>
    );
  }

  function renderTab() {
    switch (tab) {
      case 'HOME': return renderHome();
      case 'RECORDS': return renderOrders(records);
      case 'PAYMENTS': return renderPayments();
      case 'PROFILE': return renderProfile();
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          style={styles.menuButton}
          onPress={() => setMenuOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Open customer menu"
        >
          <AppIcon name="menu" color="#4169e1" size={22} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{businessName}</Text>
          <Text style={styles.title}>Hello, {customerName.split(' ')[0]}</Text>
        </View>
        <Pressable
          style={styles.headerMark}
          onPress={() => setTab('PROFILE')}
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
        >
          <Text style={styles.headerAvatarText}>{customerName.trim().charAt(0).toUpperCase()}</Text>
        </Pressable>
      </View>
      {loading ? (
        <ActivityIndicator style={styles.loader} color="#147653" />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
            />
          }
        >
          {error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => void load()}><Text style={styles.retry}>Retry</Text></Pressable>
            </View>
          ) : null}
          {renderTab()}
        </ScrollView>
      )}
      <View style={styles.tabBar}>
        {MENU_ITEMS.map((item) => (
          <Pressable
            key={item.id}
            style={styles.tabBarItem}
            onPress={() => setTab(item.id)}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: tab === item.id }}
          >
            <AppIcon name={item.icon} size={19} color={tab === item.id ? '#4169e1' : '#89958d'} />
            <Text style={[styles.tabBarLabel, tab === item.id && styles.tabBarLabelActive]}>
              {item.tabLabel}
            </Text>
          </Pressable>
        ))}
      </View>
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
            accessibilityLabel="Close customer menu"
          />
          <SafeAreaView style={styles.drawer} edges={['top', 'bottom']}>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrandMark}>
                <AppIcon name="home" color="#147653" size={20} />
              </View>
              <View style={styles.drawerBrandCopy}>
                <Text style={styles.drawerBrandName}>{businessName}</Text>
                <Text style={styles.drawerBrandSubtitle}>Customer portal</Text>
              </View>
              <Pressable
                style={styles.closeButton}
                onPress={() => setMenuOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close menu"
              >
                <AppIcon name="close" color="#66766d" size={19} />
              </Pressable>
            </View>

            <View style={styles.drawerCustomer}>
              <View style={styles.drawerAvatar}>
                <Text style={styles.drawerAvatarText}>{customerName.trim().charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.drawerCustomerCopy}>
                <Text style={styles.drawerCustomerName} numberOfLines={1}>{customerName}</Text>
                <Text style={styles.drawerCustomerPhone} numberOfLines={1}>
                  {profile?.customer?.phone ?? customerAccount?.customer.phone}
                </Text>
              </View>
            </View>

            <Text style={styles.menuSectionLabel}>YOUR ACCOUNT</Text>
            <View style={styles.menuItems}>
              {MENU_ITEMS.map((item) => (
                <Pressable
                  key={item.id}
                  style={[styles.menuItem, tab === item.id && styles.menuItemActive]}
                  onPress={() => {
                    setTab(item.id);
                    setMenuOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: tab === item.id }}
                >
                  <AppIcon name={item.icon} size={19} color={tab === item.id ? '#4169e1' : '#829087'} />
                  <Text style={[styles.menuItemText, tab === item.id && styles.menuItemTextActive]}>
                    {item.label}
                  </Text>
                  {tab === item.id ? <View style={styles.activeIndicator} /> : null}
                </Pressable>
              ))}
            </View>

            <View style={styles.drawerSpacer} />
            <Pressable
              style={styles.drawerSignOut}
              onPress={() => {
                setMenuOpen(false);
                void logout();
              }}
              accessibilityRole="button"
            >
              <AppIcon name="signOut" color="#b3483d" size={18} />
              <Text style={styles.drawerSignOutText}>Sign out</Text>
            </Pressable>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, paddingVertical: 14, gap: 12, backgroundColor: '#f9fbf9', borderBottomWidth: 1, borderBottomColor: '#e9eeea' },
  menuButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#eef2ff', alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#628471', fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: '#193126', fontSize: 20, fontWeight: '800', marginTop: 3 },
  headerMark: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#e6f3eb', alignItems: 'center', justifyContent: 'center' },
  headerAvatarText: { color: '#147653', fontSize: 16, fontWeight: '800' },
  loader: { marginTop: 38 },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  tabBar: { minHeight: 62, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 4, paddingTop: 6, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e8ede9' },
  tabBarItem: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tabBarLabel: { color: '#89958d', fontSize: 9, fontWeight: '600' },
  tabBarLabelActive: { color: '#4169e1', fontWeight: '800' },
  balanceCard: { backgroundColor: '#147653', padding: 21, borderRadius: 21, marginBottom: 13 },
  cardEyebrow: { color: '#b8d8c5', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  balance: { color: '#fff', fontSize: 35, fontWeight: '800', marginTop: 8 },
  balanceSettled: { color: '#b8e2c8' },
  balanceHint: { color: '#d2e4d8', fontSize: 12, marginTop: 5 },
  balanceTotals: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#ffffff30', paddingTop: 13, marginTop: 16 },
  balanceTotalText: { color: '#e1eee5', fontSize: 12, fontWeight: '600' },
  quickActions: { gap: 9, marginBottom: 19 },
  primaryAction: { minHeight: 49, borderRadius: 14, backgroundColor: '#147653', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  actionText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  secondaryAction: { minHeight: 47, borderRadius: 14, borderWidth: 1, borderColor: '#d7ddff', backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryActionText: { color: '#4169e1', fontSize: 13, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2, marginBottom: 9 },
  sectionTitle: { color: '#24372d', fontSize: 16, fontWeight: '800', marginTop: 18, marginBottom: 9 },
  muted: { color: '#87938b', fontSize: 12 },
  orderCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 15, padding: 14, marginBottom: 9 },
  orderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  orderTitle: { color: '#23372c', fontSize: 14, fontWeight: '700', flex: 1 },
  status: { color: '#4169e1', fontSize: 11, fontWeight: '700', backgroundColor: '#eef2ff', borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5 },
  orderTotal: { color: '#4169e1', fontSize: 12, fontWeight: '700', marginTop: 8 },
  invoiceNumber: { color: '#53675b', fontSize: 11, fontWeight: '700', marginTop: 7 },
  rejection: { color: '#b3483d', fontSize: 12, marginTop: 7 },
  emptyText: { color: '#87938b', backgroundColor: '#fff', padding: 18, borderRadius: 14, textAlign: 'center', lineHeight: 20 },
  historyCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 15, padding: 14, marginBottom: 9 },
  historyAmount: { color: '#147653', fontSize: 14, fontWeight: '800' },
  reversedAmount: { color: '#aab', textDecorationLine: 'line-through' },
  profileCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 18, padding: 20, alignItems: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 19, backgroundColor: '#e6f3eb', alignItems: 'center', justifyContent: 'center', marginBottom: 11 },
  avatarText: { color: '#147653', fontSize: 24, fontWeight: '800' },
  profileName: { color: '#193126', fontSize: 18, fontWeight: '800', marginBottom: 4 },
  profileDivider: { height: 1, backgroundColor: '#edf0ed', width: '100%', marginVertical: 18 },
  profileLabel: { color: '#93a097', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginTop: 10 },
  profileValue: { color: '#34483b', fontSize: 14, fontWeight: '600', marginTop: 4 },
  errorCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: '#fff1ef', borderRadius: 12, padding: 12, marginBottom: 12 },
  errorText: { color: '#b63e32', flex: 1, fontSize: 13 },
  retry: { color: '#b63e32', fontWeight: '700' },
  menuOverlay: { flex: 1, flexDirection: 'row', backgroundColor: '#10241980' },
  drawer: { width: '84%', maxWidth: 330, backgroundColor: '#fbfcfb', paddingHorizontal: 17, paddingTop: 10, paddingBottom: 12, elevation: 18 },
  drawerHeader: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 11 },
  drawerBrandMark: { width: 39, height: 39, borderRadius: 13, backgroundColor: '#e5f1e9', alignItems: 'center', justifyContent: 'center' },
  drawerBrandCopy: { flex: 1 },
  drawerBrandName: { color: '#1b3025', fontSize: 14, fontWeight: '800' },
  drawerBrandSubtitle: { color: '#89958d', fontSize: 11, marginTop: 3 },
  closeButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: '#f0f3f0', alignItems: 'center', justifyContent: 'center' },
  drawerCustomer: { minHeight: 68, flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0f6f1', borderRadius: 15, paddingHorizontal: 12, marginTop: 20, marginBottom: 22 },
  drawerAvatar: { width: 41, height: 41, borderRadius: 14, backgroundColor: '#d8eadf', alignItems: 'center', justifyContent: 'center' },
  drawerAvatarText: { color: '#147653', fontSize: 16, fontWeight: '800' },
  drawerCustomerCopy: { flex: 1, marginLeft: 11 },
  drawerCustomerName: { color: '#25382d', fontSize: 13, fontWeight: '800' },
  drawerCustomerPhone: { color: '#829087', fontSize: 11, marginTop: 4 },
  menuSectionLabel: { color: '#a0aaa3', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 9, paddingHorizontal: 8 },
  menuItems: { gap: 4 },
  menuItem: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 11, borderRadius: 13 },
  menuItemActive: { backgroundColor: '#eef2ff' },
  menuItemText: { color: '#65736b', fontSize: 13, fontWeight: '600', flex: 1 },
  menuItemTextActive: { color: '#4169e1', fontWeight: '800' },
  activeIndicator: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4169e1' },
  drawerSpacer: { flex: 1 },
  drawerSignOut: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 11, borderTopWidth: 1, borderTopColor: '#edf0ed', marginTop: 12 },
  drawerSignOutText: { color: '#b3483d', fontSize: 13, fontWeight: '700' },
});
