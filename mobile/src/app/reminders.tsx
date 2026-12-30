import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import * as SMS from 'expo-sms';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatMoney } from '../lib/money';
import type { Customer, CustomerPage } from '../lib/types';
import { useDebounce } from '../hooks/useDebounce';
import AppIcon from '../components/AppIcon';

const CUSTOMER_PAGE_SIZE = 50;

type MessageTemplate = {
  id: string;
  name: string;
  body: string;
  isActive: boolean;
};

type PrepareResultItem =
  | {
      outcome: 'PREPARED';
      customerId: string;
      customerName: string;
      phone: string;
      balance: string;
      reminder: {
        id: string;
        status: string;
        message: string;
        createdAt: string;
      };
    }
  | {
      outcome: 'SKIPPED';
      customerId: string;
      customerName: string | null;
      reason: 'NOT_FOUND' | 'DEACTIVATED' | 'NO_BALANCE' | 'RECENTLY_REMINDED' | string;
      detail: string;
      existingReminderId?: string;
      lastReminderAt?: string;
    };

type PrepareResponse = {
  summary: {
    prepared: number;
    skipped: number;
  };
  results: PrepareResultItem[];
};

type ReminderLogItem = {
  id: string;
  customerId: string;
  message: string;
  balanceSnapshot: string;
  status: 'PREPARED' | 'SENT' | 'DELIVERED' | 'FAILED';
  failureReason?: string | null;
  createdAt: string;
  sentAt?: string | null;
  customer?: { id: string; name: string; phone: string };
  sentBy?: { id: string; fullName: string };
};

type ReminderListResponse = {
  reminders: ReminderLogItem[];
  page: number;
  limit: number;
  total: number;
};

function renderPreviewText(
  templateBody: string,
  customer: Customer | null,
  currency = 'USD'
): string {
  const name = customer?.name ?? 'Customer';
  const rawBalance = customer ? Number(customer.balance) : 0;
  const balance = Number.isFinite(rawBalance) ? rawBalance.toFixed(2) : '0.00';

  return templateBody
    .replace(/\{\{\s*customer_name\s*\}\}/gi, name)
    .replace(/\{\{\s*name\s*\}\}/gi, name)
    .replace(/\{\{\s*balance\s*\}\}/gi, balance)
    .replace(/\{\{\s*currency\s*\}\}/gi, currency);
}

export default function RemindersScreen() {
  const { user } = useAuth();
  const canForce = user?.role === 'OWNER' || user?.role === 'MANAGER';

  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  const [owingCustomers, setOwingCustomers] = useState<Customer[]>([]);
  const [selectedCustomers, setSelectedCustomers] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const debouncedSearch = useDebounce(customerSearch.trim(), 350);
  const [customerPage, setCustomerPage] = useState(1);
  const [customerTotal, setCustomerTotal] = useState(0);

  const [logs, setLogs] = useState<ReminderLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latestLoad = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++latestLoad.current;
    setLoading(true);
    setError(null);
    try {
      const customerParams = new URLSearchParams({
        hasBalance: 'true',
        limit: String(CUSTOMER_PAGE_SIZE),
        page: String(customerPage),
      });
      if (debouncedSearch) customerParams.set('search', debouncedSearch);
      const [customersRes, templatesRes, logsRes] = await Promise.all([
        api<CustomerPage>(`/api/customers?${customerParams.toString()}`),
        api<{ templates: MessageTemplate[] }>('/api/message-templates'),
        api<ReminderListResponse>('/api/reminders?limit=15&page=1'),
      ]);

      if (requestId !== latestLoad.current) return;
      setOwingCustomers(customersRes.customers);
      setCustomerTotal(customersRes.total);
      setSelectedCustomers((selected) => selected.map((customer) =>
        customersRes.customers.find((item) => item.id === customer.id) ?? customer
      ));

      const activeTpls = templatesRes.templates.filter((t) => t.isActive);
      setTemplates(activeTpls);
      setSelectedTemplateId((prev) =>
        activeTpls.some((template) => template.id === prev)
          ? prev
          : activeTpls[0]?.id ?? null
      );

      setLogs(logsRes.reminders);
    } catch (err) {
      if (requestId === latestLoad.current) {
        setError(err instanceof ApiError ? err.message : 'Failed to load reminders data.');
      }
    } finally {
      if (requestId === latestLoad.current) setLoading(false);
    }
  }, [customerPage, debouncedSearch]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const selectedCustomer = selectedCustomers[0] ?? null;
  const totalCustomerPages = Math.max(1, Math.ceil(customerTotal / CUSTOMER_PAGE_SIZE));

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId]
  );

  const previewMessage = useMemo(
    () => !selectedCustomer
      ? 'Select a customer to preview the personalized message.'
      : selectedTemplate
        ? renderPreviewText(selectedTemplate.body, selectedCustomer)
        : 'Choose an active message template to preview the reminder.',
    [selectedTemplate, selectedCustomer]
  );

  function toggleCustomer(customer: Customer) {
    setSelectedCustomers((selected) => selected.some((item) => item.id === customer.id)
      ? selected.filter((item) => item.id !== customer.id)
      : [...selected, customer]);
  }

  async function shouldSendRecentReminder(customerName: string, detail: string) {
    return new Promise<boolean>((resolve) => {
      let answered = false;
      const finish = (send: boolean) => {
        if (answered) return;
        answered = true;
        resolve(send);
      };
      Alert.alert(
        'Recently reminded',
        `${customerName}: ${detail}. Send anyway?`,
        [
          { text: 'Skip customer', style: 'cancel', onPress: () => finish(false) },
          { text: 'Send anyway', onPress: () => finish(true) },
        ],
        { cancelable: false, onDismiss: () => finish(false) }
      );
    });
  }

  async function prepareCustomer(customerId: string, force: boolean) {
    const response = await api<PrepareResponse>('/api/reminders', {
      method: 'POST',
      body: { templateId: selectedTemplateId, customerIds: [customerId], force },
    });
    return response.results[0] ?? null;
  }

  function confirmSendSelected() {
    if (selectedCustomers.length === 0 || !selectedTemplate) return;
    Alert.alert(
      'Send reminders?',
      `${selectedCustomers.length} personalized SMS composers will open one at a time. Unselected customers will not receive a message.`,
      [
        { text: 'Review selection', style: 'cancel' },
        { text: 'Continue', onPress: () => void runPrepareAndCompose() },
      ]
    );
  }

  async function runPrepareAndCompose() {
    const recipients = [...selectedCustomers];
    if (recipients.length === 0) {
      Alert.alert('No customers selected', 'Select the customers you want to message. Unselected customers will be skipped.');
      return;
    }
    if (!selectedTemplateId) {
      Alert.alert(
        'No template available',
        'Create or activate a message template on the backend first.'
      );
      return;
    }

    setSending(true);
    let sent = 0;
    let notSent = 0;
    let currentRecipient: string | null = null;
    const skipped: string[] = [];
    const unconfirmedRecipients: string[] = [];
    try {
      const available = await SMS.isAvailableAsync();
      if (!available) {
        Alert.alert('SMS unavailable', 'SMS composer is not available on this device.');
        return;
      }

      for (const recipient of recipients) {
        currentRecipient = recipient.name;
        let item = await prepareCustomer(recipient.id, false);
        if (!item) {
          skipped.push(`${recipient.name}: no result from the server`);
          continue;
        }
        if (item.outcome === 'SKIPPED' && item.reason === 'RECENTLY_REMINDED' && canForce) {
          const sendAnyway = await shouldSendRecentReminder(recipient.name, item.detail);
          if (sendAnyway) item = await prepareCustomer(recipient.id, true);
        }
        if (!item || item.outcome === 'SKIPPED') {
          skipped.push(`${recipient.name}: ${item?.outcome === 'SKIPPED' ? item.detail : 'no result from the server'}`);
          continue;
        }

        const { result } = await SMS.sendSMSAsync(
          [item.phone || recipient.phone],
          item.reminder.message
        );
        if (result === 'unknown') {
          unconfirmedRecipients.push(recipient.name);
          continue;
        }

        await api<{ reminder: ReminderLogItem }>(`/api/reminders/${item.reminder.id}/status`, {
          method: 'PATCH',
          body: {
            status: result === 'sent' ? 'SENT' : 'FAILED',
            ...(result === 'cancelled' ? { failureReason: 'SMS composer cancelled' } : {}),
          },
        });
        if (result === 'sent') sent += 1;
        else notSent += 1;
      }

      const summary = [
        `${sent} marked sent`,
        `${notSent} cancelled`,
        `${skipped.length} skipped`,
        ...(unconfirmedRecipients.length
          ? [`Status not confirmed for: ${unconfirmedRecipients.join(', ')}; those reminders remain prepared`]
          : []),
        ...(skipped.length ? [`Skipped: ${skipped.join('; ')}`] : []),
      ].join('. ');
      Alert.alert('Message session complete', `${summary}.`);
    } catch (err) {
      Alert.alert(
        'Message session stopped',
        `${sent} marked sent, ${notSent} cancelled, and ${skipped.length} skipped before the error${currentRecipient ? ` while processing ${currentRecipient}` : ''}. ${
          err instanceof ApiError ? err.message : 'Could not complete reminder action.'
        }`
      );
    } finally {
      setSending(false);
      void loadData();
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to customers"
        >
          <AppIcon name="back" size={20} color="#4169e1" />
        </Pressable>
        <Text style={styles.topBarTitle}>Customer care</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>CUSTOMER CARE</Text>
          <Text style={styles.pageTitle}>Payment reminders</Text>
          <Text style={styles.heroText}>
            Select the customers you want to contact. Each gets a personalized message composer one at a time.
          </Text>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void loadData()}>
              <Text style={styles.retry}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator style={{ marginTop: 32 }} />
        ) : (
          <>
            <Text style={styles.sectionTitle}>Choose customers</Text>
            <Text style={styles.muted}>
              Select only the customers to message. Anyone left unselected will be skipped.
            </Text>
            <TextInput
              style={styles.searchInput}
              value={customerSearch}
              onChangeText={(value) => {
                setCustomerSearch(value);
                setCustomerPage(1);
              }}
              placeholder="Search customers by name or phone"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!sending}
            />
            {owingCustomers.length === 0 ? (
              <Text style={styles.muted}>
                {debouncedSearch
                  ? 'No matching customers with an outstanding balance.'
                  : 'No customers currently have an outstanding balance.'}
              </Text>
            ) : (
              <View style={styles.customerList}>
                <View style={styles.selectionActions}>
                  <Text style={styles.selectionCount}>{owingCustomers.length} customers on this page</Text>
                  <View style={styles.selectionButtons}>
                    <Pressable
                      onPress={() => setSelectedCustomers((selected) => {
                        const selectedIds = new Set(selected.map((customer) => customer.id));
                        return [
                          ...selected,
                          ...owingCustomers.filter((customer) => !selectedIds.has(customer.id)),
                        ];
                      })}
                      disabled={sending}
                    >
                      <Text style={styles.selectionActionText}>Select page</Text>
                    </Pressable>
                    <Pressable onPress={() => setSelectedCustomers([])} disabled={sending}>
                      <Text style={styles.selectionActionText}>Clear</Text>
                    </Pressable>
                  </View>
                </View>
                {owingCustomers.map((c) => {
                  const active = selectedCustomers.some((item) => item.id === c.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => toggleCustomer(c)}
                      disabled={sending}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active }}
                      style={[styles.customerOption, active && styles.customerOptionActive]}
                    >
                      <View style={[styles.checkbox, active && styles.checkboxActive]}>
                        {active ? <Text style={styles.checkboxMark}>✓</Text> : null}
                      </View>
                      <View style={styles.customerCopy}>
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
                        <Text style={styles.customerPhone}>{c.phone}</Text>
                      </View>
                      <Text style={styles.customerBalance}>{formatMoney(c.balance)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {customerTotal > CUSTOMER_PAGE_SIZE ? (
              <View style={styles.pagination}>
                <Pressable
                  onPress={() => setCustomerPage((page) => Math.max(1, page - 1))}
                  disabled={customerPage <= 1 || sending}
                >
                  <Text style={[styles.selectionActionText, (customerPage <= 1 || sending) && styles.disabledText]}>
                    Previous
                  </Text>
                </Pressable>
                <Text style={styles.pageText}>Page {customerPage} of {totalCustomerPages}</Text>
                <Pressable
                  onPress={() => setCustomerPage((page) => Math.min(totalCustomerPages, page + 1))}
                  disabled={customerPage >= totalCustomerPages || sending}
                >
                  <Text style={[styles.selectionActionText, (customerPage >= totalCustomerPages || sending) && styles.disabledText]}>
                    Next
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <Text style={styles.sectionTitle}>Selected ({selectedCustomers.length})</Text>
            {selectedCustomers.length ? (
              <View style={styles.selectedWrap}>
                {selectedCustomers.map((customer) => (
                  <Pressable
                    key={customer.id}
                    style={styles.selectedChip}
                    onPress={() => toggleCustomer(customer)}
                    disabled={sending}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${customer.name} from selected customers`}
                  >
                    <Text style={styles.selectedChipText}>{customer.name} ×</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.muted}>No recipients selected. No messages will be sent.</Text>
            )}

            <Text style={styles.sectionTitle}>Message template</Text>
            {templates.length === 0 ? (
              <Text style={styles.muted}>
                No active templates are configured. Ask an owner or manager to create one.
              </Text>
            ) : (
              <View style={styles.chipWrap}>
                {templates.map((tpl) => {
                  const active = tpl.id === selectedTemplateId;
                  return (
                    <Pressable
                      key={tpl.id}
                      onPress={() => setSelectedTemplateId(tpl.id)}
                      disabled={sending}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {tpl.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Text style={styles.sectionTitle}>Message preview</Text>
            <View style={styles.previewCard}>
              <Text style={styles.previewMeta}>
                {selectedCustomer
                  ? `Preview for ${selectedCustomer.name} (${selectedCustomer.phone})`
                  : 'Choose recipients to preview their message'}
              </Text>
              <Text style={styles.previewBody}>{previewMessage}</Text>
              {selectedCustomers.length > 1 ? (
                <Text style={styles.previewMeta}>
                  Each selected customer will get a separate message with their own balance.
                </Text>
              ) : null}
            </View>

            <Pressable
              onPress={confirmSendSelected}
              disabled={sending || selectedCustomers.length === 0 || !selectedTemplate}
              style={[
                styles.sendBtn,
                (sending || selectedCustomers.length === 0 || !selectedTemplate) && styles.sendBtnDisabled,
              ]}
            >
              <Text style={styles.sendBtnText}>
                {sending
                  ? 'Sending one by one...'
                  : `Open SMS composer for ${selectedCustomers.length} selected`}
              </Text>
            </Pressable>

            <Text style={styles.sectionTitle}>Recent activity</Text>
            {logs.length === 0 ? (
              <Text style={styles.muted}>No reminder logs yet.</Text>
            ) : (
              logs.map((item) => (
                <View key={item.id} style={styles.logCard}>
                  <View style={styles.logTop}>
                    <Text style={styles.logCustomer}>
                      {item.customer?.name ?? item.customerId}
                    </Text>
                    <Text style={styles.logStatus}>{item.status}</Text>
                  </View>
                  <Text style={styles.logMsg}>{item.message}</Text>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7f5' },
  topBar: {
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
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: { color: '#25382d', fontSize: 15, fontWeight: '700', marginLeft: 13 },
  content: { padding: 18, paddingBottom: 40 },
  hero: {
    backgroundColor: '#183d2e',
    padding: 20,
    borderRadius: 20,
    marginBottom: 8,
  },
  eyebrow: { color: '#b8d7c6', fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  pageTitle: { color: '#fff', fontSize: 23, fontWeight: '800', marginTop: 6 },
  heroText: { color: '#d3e2d9', fontSize: 13, lineHeight: 19, marginTop: 7 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#24372d',
    marginTop: 19,
    marginBottom: 9,
  },
  muted: { color: '#7d8981', fontSize: 14, marginBottom: 6, lineHeight: 21 },
  searchInput: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e1e8e2',
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: '#25382d',
    fontSize: 14,
    marginBottom: 10,
  },
  customerList: { gap: 7 },
  selectionActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  selectionCount: { color: '#78857d', fontSize: 12, fontWeight: '600' },
  selectionButtons: { flexDirection: 'row', gap: 15 },
  selectionActionText: { color: '#4169e1', fontSize: 12, fontWeight: '800' },
  disabledText: { opacity: 0.45 },
  customerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e1e8e2',
    borderRadius: 13,
    paddingHorizontal: 11,
    paddingVertical: 10,
    gap: 10,
  },
  customerOptionActive: { backgroundColor: '#eef2ff', borderColor: '#c7d2fe' },
  checkbox: {
    width: 21,
    height: 21,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#bac4be',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: { backgroundColor: '#4169e1', borderColor: '#4169e1' },
  checkboxMark: { color: '#fff', fontSize: 13, lineHeight: 16, fontWeight: '800' },
  customerCopy: { flex: 1 },
  customerPhone: { color: '#87938b', fontSize: 11, marginTop: 2 },
  customerBalance: { color: '#4169e1', fontSize: 12, fontWeight: '800' },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  pageText: { color: '#78857d', fontSize: 12, fontWeight: '600' },
  selectedWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  selectedChip: {
    backgroundColor: '#eef2ff',
    borderColor: '#c7d2fe',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 13,
  },
  selectedChipText: { color: '#3156c5', fontSize: 12, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e1e8e2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
  },
  chipActive: {
    backgroundColor: '#eef2ff',
    borderColor: '#c7d2fe',
  },
  chipText: { fontSize: 13, fontWeight: '600', color: '#526158' },
  chipTextActive: { color: '#4169e1' },
  previewCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e4eae5',
  },
  previewMeta: { fontSize: 12, color: '#829087', marginBottom: 8, fontWeight: '700' },
  previewBody: { fontSize: 15, color: '#25382d', lineHeight: 23 },
  sendBtn: {
    marginTop: 12,
    backgroundColor: '#147653',
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  sendBtnDisabled: { opacity: 0.45 },
  sendBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  logCard: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e8ede9',
    marginBottom: 9,
  },
  logTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  logCustomer: { fontWeight: '700', fontSize: 14, color: '#26392e' },
  logStatus: { fontWeight: '800', fontSize: 11, color: '#147653' },
  logMsg: { fontSize: 13, color: '#77847b', lineHeight: 19 },
  errorBox: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fff1ef',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: { color: '#b63e32', flex: 1, paddingRight: 12 },
  retry: { color: '#b63e32', fontWeight: '700' },
});