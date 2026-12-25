import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, ApiError } from '../lib/api';
import { isPositive } from '../lib/money';
import AppIcon from './AppIcon';

export type EntryKind = 'credit' | 'payment';

const METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'MOBILE_MONEY', label: 'Mobile money' },
  { value: 'BANK_TRANSFER', label: 'Bank' },
  { value: 'OTHER', label: 'Other' },
];

type Props = {
  kind: EntryKind;
  customerId: string;
  customerName: string;
  idempotencyKey: string;
  isCorrection?: boolean;
  initialAmount?: string;
  initialNote?: string;
  initialMethod?: string;
  onClose: () => void;
  onSaved: () => void;
};

export default function EntryForm({
  kind,
  customerId,
  customerName,
  idempotencyKey,
  isCorrection = false,
  initialAmount = '',
  initialNote = '',
  initialMethod = 'CASH',
  onClose,
  onSaved,
}: Props) {
  const isPayment = kind === 'payment';

  const [amount, setAmount] = useState(initialAmount);
  const [note, setNote] = useState(initialNote);
  const [method, setMethod] = useState(initialMethod);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSave() {
    if (busy) return; // ignore double taps

    const cleaned = amount.trim().replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned) || !isPositive(cleaned)) {
      setError('Enter an amount like 15 or 15.50.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      if (isPayment) {
        await api('/api/payments', {
          method: 'POST',
          body: { customerId, amount: cleaned, method, idempotencyKey },
        });
      } else {
        await api('/api/credit-entries', {
          method: 'POST',
          body: {
            customerId,
            amount: cleaned,
            description: note.trim() || undefined,
            idempotencyKey,
          },
        });
      }
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 0) {
          setError(
            'Could not confirm it was saved. Tap Save again to retry. It will not be recorded twice.'
          );
        } else if (err.status === 409) {
          setError(
            'This was already saved with different details. Close this form and check the history before trying again.'
          );
        } else if (err.details?.length) {
          setError(err.details.join('\n'));
        } else {
          setError(err.message);
        }
      } else {
        setError('Something went wrong.');
      }
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.heading}>
            <View style={styles.titleGroup}>
              <View style={[styles.iconBox, isPayment ? styles.paymentIcon : styles.creditIcon]}>
                <AppIcon
                  name={isPayment ? 'payments' : 'credit'}
                  size={20}
                  color={isPayment ? '#147653' : '#30483a'}
                />
              </View>
              <View style={styles.titleCopy}>
                <Text style={styles.title}>
                  {isCorrection
                    ? `Correct ${isPayment ? 'payment' : 'credit'}`
                    : isPayment
                      ? 'Record payment'
                      : 'Add credit'}
                </Text>
                <Text style={styles.sub}>{customerName}</Text>
              </View>
            </View>
            <Pressable
              style={styles.closeButton}
              onPress={onClose}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Close form"
            >
              <AppIcon name="close" size={18} color="#617067" />
            </Pressable>
          </View>

          {isCorrection ? (
            <View style={styles.correctionNotice}>
              <Text style={styles.correctionNoticeText}>
                The original entry is reversed. Saving records its replacement.
              </Text>
            </View>
          ) : null}

          <Text style={styles.label}>Amount</Text>
          <TextInput
            style={styles.input}
            placeholder="0.00"
            placeholderTextColor="#a0aaa4"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            autoFocus
          />

          {isPayment ? (
            <View style={styles.methods}>
              {METHODS.map((m) => (
                <Pressable
                  key={m.value}
                  onPress={() => setMethod(m.value)}
                  style={[styles.chip, method === m.value && styles.chipActive]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: method === m.value }}
                >
                  <Text style={[styles.chipText, method === m.value && styles.chipTextActive]}>
                    {m.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <TextInput
              style={styles.input}
              placeholder="Description (optional)"
              placeholderTextColor="#a0aaa4"
              value={note}
              onChangeText={setNote}
              maxLength={255}
            />
          )}

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable style={[styles.button, styles.cancel]} onPress={onClose} disabled={busy}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.save, busy && styles.busy]}
              onPress={onSave}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveText}>
                  {isCorrection ? 'Save correction' : 'Save'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(11,25,18,0.45)' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 21,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 10,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 3,
    backgroundColor: '#d7dfd9',
    alignSelf: 'center',
    marginBottom: 10,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  titleGroup: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentIcon: { backgroundColor: '#e6f3eb' },
  creditIcon: { backgroundColor: '#edf1ee' },
  titleCopy: { marginLeft: 12, flex: 1 },
  title: { fontSize: 19, fontWeight: '800', color: '#1b3025' },
  sub: { fontSize: 13, color: '#829087', marginTop: 3 },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#f1f5f2',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  label: { color: '#34483b', fontSize: 13, fontWeight: '700', marginTop: 3 },
  input: {
    borderWidth: 1,
    borderColor: '#e2e8e3',
    backgroundColor: '#f8faf8',
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 17,
    color: '#1d3025',
  },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#e2e8e3',
    backgroundColor: '#fff',
    borderRadius: 13,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  chipActive: { backgroundColor: '#e6f3eb', borderColor: '#aad0b8' },
  chipText: { fontSize: 13, color: '#526158', fontWeight: '600' },
  chipTextActive: { color: '#176849', fontWeight: '700' },
  errorBox: { backgroundColor: '#fff1ef', borderRadius: 12, padding: 11 },
  error: { color: '#b63e32', fontSize: 13, lineHeight: 19 },
  correctionNotice: {
    backgroundColor: '#fff8e9',
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: '#f1e3be',
  },
  correctionNoticeText: { color: '#7b6330', fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 5 },
  button: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: { backgroundColor: '#eef3ef' },
  cancelText: { fontSize: 15, fontWeight: '700', color: '#526158' },
  save: { backgroundColor: '#147653' },
  saveText: { fontSize: 15, fontWeight: '700', color: '#fff' },
  busy: { opacity: 0.7 },
});