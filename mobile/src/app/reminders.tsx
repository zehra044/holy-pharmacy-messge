import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { router } from 'expo-router';
import * as SMS from 'expo-sms';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatMoney } from '../lib/money';
import type { Customer, CustomerPage } from '../lib/types';
import AppIcon from '../components/AppIcon';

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
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const [logs, setLogs] = useState<ReminderLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [customersRes, templatesRes, logsRes] = await Promise.all([
        api<CustomerPage>('/api/customers?hasBalance=true&limit=50&page=1'),
        api<{ templates: MessageTemplate[] }>('/api/message-templates'),
        api<ReminderListResponse>('/api/reminders?limit=15&page=1'),
      ]);

      setOwingCustomers(customersRes.customers);
      setSelectedCustomerId((prev) =>
        customersRes.customers.some((customer) => customer.id === prev)
          ? prev
          : customersRes.customers[0]?.id ?? null
      );

      const activeTpls = templatesRes.templates.filter((t) => t.isActive);
      setTemplates(activeTpls);
      setSelectedTemplateId((prev) =>
        activeTpls.some((template) => template.id === prev)
          ? prev
          : activeTpls[0]?.id ?? null
      );

      setLogs(logsRes.reminders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load reminders data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedCustomer = useMemo(
    () => owingCustomers.find((c) => c.id === selectedCustomerId) ?? null,
    [owingCustomers, selectedCustomerId]
  );

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId]
  );

  const previewMessage = useMemo(
    () => selectedTemplate
      ? renderPreviewText(selectedTemplate.body, selectedCustomer)
      : 'Choose an active message template to preview the reminder.',
    [selectedTemplate, selectedCustomer]
  );

  async function runPrepareAndCompose(force: boolean) {
    if (!selectedCustomer) {
      Alert.alert('No customer selected', 'Choose a customer with an outstanding balance.');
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
    try {
      const available = await SMS.isAvailableAsync();
      if (!available) {
        Alert.alert('SMS unavailable', 'SMS composer is not available on this device.');
        return;
      }

      const prepRes = await api<PrepareResponse>('/api/reminders', {
        method: 'POST',
        body: {
          templateId: selectedTemplateId,
          customerIds: [selectedCustomer.id],
          force,
        },
      });

      const item = prepRes.results[0];
      if (!item) {
        Alert.alert('No result', 'Nothing was returned for this customer.');
        return;
      }

      if (item.outcome === 'SKIPPED') {
        if (item.reason === 'RECENTLY_REMINDED' && canForce && !force) {
          Alert.alert(
            'Recently reminded',
            `${item.detail}. Send anyway?`,
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Send anyway',
                onPress: () => {
                  void runPrepareAndCompose(true);
                },
              },
            ]
          );
        } else {
          Alert.alert('Skipped', item.detail || item.reason);
        }
        void loadData();
        return;
      }

      const { result } = await SMS.sendSMSAsync(
        [item.phone || selectedCustomer.phone],
        item.reminder.message
      );

      if (result === 'unknown') {
        Alert.alert(
          'Status not confirmed',
          'The SMS app could not confirm whether it was sent, so this reminder remains prepared.'
        );
        void loadData();
        return;
      }

      const nextStatus = result === 'sent' ? 'SENT' : 'FAILED';
      await api<{ reminder: ReminderLogItem }>(`/api/reminders/${item.reminder.id}/status`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          ...(result === 'cancelled' ? { failureReason: 'SMS composer cancelled' } : {}),
        },
      });

      Alert.alert(
        result === 'sent' ? 'Reminder marked sent' : 'Reminder not sent',
        result === 'sent'
          ? 'Carrier delivery is tracked separately.'
          : 'The SMS composer was cancelled. You can try again later.'
      );
      void loadData();
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof ApiError ? err.message : 'Could not complete reminder action.'
      );
    } finally {
      setSending(false);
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
          <AppIcon name="back" size={20} color="#1e3b2d" />
        </Pressable>
        <Text style={styles.topBarTitle}>Customer care</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>CUSTOMER CARE</Text>
          <Text style={styles.pageTitle}>Payment reminders</Text>
          <Text style={styles.heroText}>
            Choose an account and message, review it, then open your SMS app.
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
            <Text style={styles.sectionTitle}>Customer</Text>
            {owingCustomers.length === 0 ? (
              <Text style={styles.muted}>No customers currently have an outstanding balance.</Text>
            ) : (
              <View style={styles.chipWrap}>
                {owingCustomers.map((c) => {
                  const active = c.id === selectedCustomerId;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setSelectedCustomerId(c.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {c.name} ({formatMoney(c.balance)})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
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
                To: {selectedCustomer?.name ?? '—'} ({selectedCustomer?.phone ?? 'no phone'})
              </Text>
              <Text style={styles.previewBody}>{previewMessage}</Text>
            </View>

            <Pressable
              onPress={() => void runPrepareAndCompose(false)}
              disabled={sending || !selectedCustomer || !selectedTemplate}
              style={[
                styles.sendBtn,
                (sending || !selectedCustomer || !selectedTemplate) && styles.sendBtnDisabled,
              ]}
            >
              <Text style={styles.sendBtnText}>
                {sending ? 'Working...' : 'Prepare & Open SMS Composer'}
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
    backgroundColor: '#e8f2eb',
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
    backgroundColor: '#e3f1e8',
    borderColor: '#b6d6c3',
  },
  chipText: { fontSize: 13, fontWeight: '600', color: '#526158' },
  chipTextActive: { color: '#176849' },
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