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
import { formatDateDisplay } from '../../lib/date';
import type {
  Balance,
  CustomerWorkspaceInvoice,
  CustomerWorkspacePayment,
  CustomerWorkspaceProduct,
} from '../../lib/types';

type Tab = 'HOME' | 'SUMMARY' | 'RECORDS' | 'INVENTORY' | 'PAYMENTS' | 'PROFILE';
type PortalSummary = {
  balance: Balance;
  invoices: CustomerWorkspaceInvoice[];
  payments: CustomerWorkspacePayment[];
  products: CustomerWorkspaceProduct[];
};

const MENU_ITEMS: { id: Tab; label: string; tabLabel: string; icon: 'home' | 'credit' | 'archive' | 'payments' | 'person' }[] = [
  { id: 'HOME', label: 'Overview', tabLabel: 'Home', icon: 'home' },
  { id: 'RECORDS', label: 'Purchases', tabLabel: 'Orders', icon: 'archive' },
  { id: 'INVENTORY', label: 'Inventory', tabLabel: 'Stock', icon: 'credit' },
  { id: 'PAYMENTS', label: 'Payments', tabLabel: 'Payments', icon: 'payments' },
  { id: 'PROFILE', label: 'My profile', tabLabel: 'Profile', icon: 'person' },
];

function statusLabel(status: CustomerWorkspaceInvoice['status']) {
  return status === 'POSTED' ? 'Recorded' : 'Reversed';
}

function displayDate(value: string) {
  return formatDateDisplay(value);
}

function amountPrefix(currency: string) {
  return currency === 'USD' ? '$' : `${currency} `;
}

function InvoiceCard({ invoice, currency }: { invoice: CustomerWorkspaceInvoice; currency: string }) {
  const isHistoricalCredit = !invoice.invoiceNumber && invoice.items.length === 0;
  return (
    <Pressable
      style={styles.orderCard}
      onPress={() => router.push({ pathname: '/portal/order/[id]', params: { id: invoice.id } })}
      accessibilityRole="button"
    >
      <View style={styles.orderHeader}>
        <Text style={styles.orderTitle}>{isHistoricalCredit ? 'Historical balance entry' : 'Purchase order'}</Text>
        <Text style={styles.status}>{statusLabel(invoice.status)}</Text>
      </View>
      <Text style={styles.muted}>
        {displayDate(invoice.collectionDate)} · {invoice.items.length} {invoice.items.length === 1 ? 'product' : 'products'}
      </Text>
      {invoice.invoiceNumber ? (
        <Text style={styles.invoiceNumber}>Invoice {invoice.invoiceNumber}</Text>
      ) : null}
      {invoice.amount ? (
        <Text style={styles.orderTotal}>
          Order total: {formatMoney(invoice.amount, amountPrefix(currency))}
        </Text>
      ) : null}
      {invoice.status === 'REVERSED' && invoice.reversalReason ? (
        <Text style={styles.rejection}>Reversal: {invoice.reversalReason}</Text>
      ) : null}
    </Pressable>
  );
}

export default function CustomerPortalScreen() {
  const { customerWorkspace, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('HOME');
  const [summary, setSummary] = useState<PortalSummary | null>(null);
  const [invoices, setInvoices] = useState<CustomerWorkspaceInvoice[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const summaryResponse = await api<PortalSummary>('/api/customer-portal/summary');
      setSummary(summaryResponse);
      setInvoices(summaryResponse.invoices);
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

  const currency = summary?.balance.currency ?? customerWorkspace?.currency ?? 'USD';
  const prefix = amountPrefix(currency);
  const customerName = customerWorkspace?.customerName ?? 'Customer';
  const records = invoices;

  function renderBalanceCard() {
    if (!summary) return null;
    const outstanding = isPositive(summary.balance.balance);
    return (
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
    );
  }

  function renderHome() {
    return (
      <>
        {renderBalanceCard()}
        <View style={styles.quickActions}>
          <Pressable style={styles.primaryAction} onPress={() => router.push('/portal/new-invoice')}>
            <AppIcon name="add" color="#fff" size={19} />
            <Text style={styles.actionText}>Purchase</Text>
          </Pressable>
          <Pressable style={styles.secondaryAction} onPress={() => router.push('/portal/new-payment')}>
            <AppIcon name="payments" color="#4169e1" size={19} />
            <Text style={styles.secondaryActionText}>Payment</Text>
          </Pressable>
        </View>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Your activity</Text>
          <Text style={styles.muted}>{invoices.length} recorded</Text>
        </View>
        {invoices.slice(0, 4).map((invoice) => (
          <InvoiceCard key={invoice.id} invoice={invoice} currency={currency} />
        ))}
        {invoices.length === 0 ? (
          <Text style={styles.emptyText}>Your purchases will appear here.</Text>
        ) : null}
        <Text style={styles.sectionTitle}>Recent purchases</Text>
        {records.slice(0, 3).map((invoice) => (
          <InvoiceCard key={invoice.id} invoice={invoice} currency={currency} />
        ))}
      </>
    );
  }

  function renderInvoices(items: CustomerWorkspaceInvoice[]) {
    return items.length ? (
      items.map((invoice) => <InvoiceCard key={invoice.id} invoice={invoice} currency={currency} />)
    ) : (
      <Text style={styles.emptyText}>No purchases recorded yet.</Text>
    );
  }

  function renderSummary() {
    const datedEntries = [
      ...(summary?.invoices ?? []).map((invoice) => ({
        kind: 'invoice' as const,
        date: invoice.collectionDate,
        sortTime: invoice.submittedAt,
        invoice,
      })),
      ...(summary?.payments ?? []).map((payment) => ({
        kind: 'payment' as const,
        date: payment.paymentDate,
        sortTime: payment.createdAt,
        payment,
      })),
    ].sort((left, right) => left.date.localeCompare(right.date) || left.sortTime.localeCompare(right.sortTime));
    const includedChanges = datedEntries.reduce((total, entry) => {
      const posted = entry.kind === 'invoice' ? entry.invoice.status === 'POSTED' : entry.payment.status === 'POSTED';
      if (!posted) return total;
      const value = Number(entry.kind === 'invoice' ? entry.invoice.amount : entry.payment.amount);
      return total + (entry.kind === 'invoice' ? value : -value);
    }, 0);
    let runningBalance = Number(summary?.balance.balance ?? 0) - includedChanges;
    const entries = datedEntries.map((entry) => {
      const isPosted = entry.kind === 'invoice' ? entry.invoice.status === 'POSTED' : entry.payment.status === 'POSTED';
      const value = Number(entry.kind === 'invoice' ? entry.invoice.amount : entry.payment.amount);
      const change = isPosted ? (entry.kind === 'invoice' ? value : -value) : 0;
      runningBalance += change;
      return { ...entry, balanceAfter: runningBalance };
    });

    return (
      <>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Account summary</Text>
          <Text style={styles.muted}>{entries.length} entries</Text>
        </View>
        {entries.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View style={styles.ledgerTable}>
              <View style={styles.ledgerHeader}>
                <Text style={styles.ledgerColumn}>Type</Text>
                <Text style={styles.ledgerDateColumn}>Date</Text>
                <Text style={styles.ledgerReference}>No.</Text>
                <Text style={styles.ledgerMoneyColumn}>Amount</Text>
                <Text style={styles.ledgerMoneyColumn}>Balance</Text>
              </View>
              {entries.map((entry) => {
                const isInvoice = entry.kind === 'invoice';
                const isPosted = isInvoice ? entry.invoice.status === 'POSTED' : entry.payment.status === 'POSTED';
                const reference = isInvoice
                  ? entry.invoice.invoiceNumber ?? '—'
                  : entry.payment.receiptNumber ?? '—';
                const value = Number(isInvoice ? entry.invoice.amount : entry.payment.amount);
                const amount = isInvoice ? value : -value;
                return (
                  <Pressable
                    key={`${entry.kind}-${isInvoice ? entry.invoice.id : entry.payment.id}`}
                    style={styles.ledgerRow}
                    onPress={isInvoice
                      ? () => router.push({ pathname: '/portal/order/[id]', params: { id: entry.invoice.id } })
                      : undefined}
                    accessibilityRole={isInvoice ? 'button' : undefined}
                    accessibilityLabel={isInvoice ? 'Open invoice details' : undefined}
                  >
                    <Text style={[styles.ledgerColumn, isInvoice ? styles.ledgerActiveCredit : styles.ledgerActiveDebit]}>
                      {isInvoice ? 'Invoice' : 'Payment'}
                    </Text>
                    <Text style={styles.ledgerDateColumn}>{displayDate(entry.date)}</Text>
                    <Text style={styles.ledgerReference} numberOfLines={1}>{reference}</Text>
                    <Text style={[styles.ledgerMoneyColumn, !isPosted && styles.reversedAmount]}>
                      {amount < 0 ? '−' : ''}{formatMoney(Math.abs(amount).toFixed(2), prefix)}
                    </Text>
                    <Text style={styles.ledgerMoneyColumn}>{formatMoney(entry.balanceAfter.toFixed(2), prefix)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        ) : null}
        {entries.length === 0 ? (
          <Text style={styles.emptyText}>Invoices and payments you record will appear here.</Text>
        ) : null}
      </>
    );
  }

  function renderPayments() {
    return (
      <>
        <Pressable style={styles.primaryAction} onPress={() => router.push('/portal/new-payment')}>
          <AppIcon name="payments" color="#fff" size={19} />
          <Text style={styles.actionText}>Payment</Text>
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
            {payment.receiptNumber ? <Text style={styles.muted}>Receipt {payment.receiptNumber}</Text> : null}
            {payment.invoiceDate ? (
              <Text style={styles.muted}>
                Applied to purchase received {displayDate(payment.invoiceDate)}
                {payment.invoiceNumber ? ` · Invoice ${payment.invoiceNumber}` : ''}
              </Text>
            ) : null}
            <Text style={styles.muted}>Recorded by {payment.createdBy.fullName}</Text>
            {payment.reversalReason ? (
              <Text style={styles.rejection}>Reversal: {payment.reversalReason}</Text>
            ) : null}
          </View>
        ))}
      </>
    );
  }

  function renderInventory() {
    const products = summary?.products ?? [];
    if (!products.length) {
      return (
        <View style={styles.emptyInventory}>
          <Text style={styles.sectionTitle}>No items in inventory yet</Text>
          <Text style={styles.emptyText}>Record a purchase and its items will appear here.</Text>
          <Pressable style={styles.primaryAction} onPress={() => router.push('/portal/new-invoice')}>
            <AppIcon name="add" color="#fff" size={19} />
            <Text style={styles.actionText}>Record purchase</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <>
        <Text style={styles.inventoryHint}>Purchases add items to this list. Stock reduction is not tracked yet.</Text>
        {products.map((product) => (
          <View key={product.id} style={styles.historyCard}>
            <Text style={styles.orderTitle}>{product.name}</Text>
            {product.lastUnitPrice ? (
              <Text style={styles.muted}>Price {formatMoney(product.lastUnitPrice, prefix)}</Text>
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
        <Text style={styles.muted}>{customerWorkspace?.phone}</Text>
        <View style={styles.profileDivider} />
        <Text style={styles.profileLabel}>Username</Text>
        <Text style={styles.profileValue}>{customerWorkspace?.username}</Text>
        <Text style={styles.profileLabel}>Account currency</Text>
        <Text style={styles.profileValue}>{currency}</Text>
      </View>
    );
  }

  function renderTab() {
    switch (tab) {
      case 'HOME': return renderHome();
      case 'SUMMARY': return renderSummary();
      case 'RECORDS': return renderInvoices(records);
      case 'INVENTORY': return renderInventory();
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
          <Text style={styles.eyebrow}>CUSTOMER ACCOUNT</Text>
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
                <Text style={styles.drawerBrandName}>Customer account</Text>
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
                  {customerWorkspace?.phone}
                </Text>
              </View>
            </View>

            <Text style={styles.menuSectionLabel}>YOUR ACCOUNT</Text>
            <Pressable
              style={[styles.menuItem, tab === 'SUMMARY' && styles.menuItemActive]}
              onPress={() => {
                setTab('SUMMARY');
                setMenuOpen(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'SUMMARY' }}
            >
              <AppIcon name="credit" size={19} color={tab === 'SUMMARY' ? '#4169e1' : '#829087'} />
              <Text style={[styles.menuItemText, tab === 'SUMMARY' && styles.menuItemTextActive]}>Summary</Text>
              {tab === 'SUMMARY' ? <View style={styles.activeIndicator} /> : null}
            </Pressable>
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
  ledgerTable: { minWidth: 560 },
  ledgerHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  ledgerDateColumn: { width: 80, color: '#89958d', fontSize: 10, fontWeight: '700' },
  ledgerColumn: { width: 60, color: '#89958d', fontSize: 10, fontWeight: '700' },
  ledgerReference: { width: 48, color: '#89958d', fontSize: 10, fontWeight: '700' },
  ledgerMoneyColumn: { width: 92, color: '#89958d', fontSize: 10, fontWeight: '700', textAlign: 'right' },
  ledgerRow: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 12, padding: 10, marginBottom: 7, flexDirection: 'row', alignItems: 'center', gap: 8 },
  ledgerActiveCredit: { color: '#147653' },
  ledgerActiveDebit: { color: '#4169e1' },
  ledgerAmount: { flex: 1, color: '#25382d', fontSize: 11, fontWeight: '700', textAlign: 'right' },
  ledgerBalance: { flex: 1, color: '#147653', fontSize: 11, fontWeight: '800', textAlign: 'right' },
  inventoryHint: { color: '#718078', fontSize: 12, lineHeight: 18, marginTop: 13, marginBottom: 12 },
  emptyInventory: { alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ede9', borderRadius: 16, padding: 22, marginTop: 18, gap: 12 },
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
