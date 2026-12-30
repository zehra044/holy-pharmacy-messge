import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import EntryForm, { type EntryKind } from "../../components/EntryForm";
import AppIcon from "../../components/AppIcon";
import { useAuth } from "../../lib/auth";
import { api, ApiError } from "../../lib/api";
import { formatMoney, isPositive } from "../../lib/money";
import type { Balance, Customer, HistoryItem } from "../../lib/types";

type CreditRow = {
  id: string;
  amount: string;
  description: string | null;
  entryDate: string;
  status: "POSTED" | "REVERSED";
  createdBy: { fullName: string };
  reversalReason?: string | null;
};

type CustomerPortalAccount = {
  id: string;
  customerId: string;
  isActive: boolean;
  createdAt: string;
  business: { name: string };
};

type PaymentRow = {
  id: string;
  amount: string;
  method: string;
  paymentDate: string;
  status: "POSTED" | "REVERSED";
  createdBy: { fullName: string };
  reversalReason?: string | null;
};

const METHOD_LABELS: Record<string, string> = {
  CASH: "Cash",
  MOBILE_MONEY: "Mobile money",
  BANK_TRANSFER: "Bank transfer",
  OTHER: "Other",
};

function moneyPrefix(currency: string): string {
  return currency === "USD" ? "$" : `${currency} `;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function HistoryRow({
  item,
  currency,
  canCorrect,
  onCorrect,
}: {
  item: HistoryItem;
  currency: string;
  canCorrect: boolean;
  onCorrect: (item: HistoryItem) => void;
}) {
  const reversed = item.status === "REVERSED";
  const isCredit = item.kind === "credit";

  return (
    <View style={styles.row}>
      <View style={styles.rowInfo}>
        <Text style={styles.rowTitle}>
          {isCredit ? "Credit" : "Payment"}
          {reversed ? " · Reversed" : ""}
        </Text>
        <Text style={styles.rowSub}>
          {formatDate(item.date)} · {item.by}
        </Text>
        {item.note ? <Text style={styles.rowSub}>{item.note}</Text> : null}
        {reversed && item.reversalReason ? (
          <Text style={styles.rowReason}>Reason: {item.reversalReason}</Text>
        ) : null}
      </View>
      <View style={styles.rowRight}>
        <Text
          style={[
            styles.amount,
            isCredit ? styles.amountCredit : styles.amountPayment,
            reversed && styles.amountReversed,
          ]}
        >
          {isCredit ? "+" : "-"}
          {formatMoney(item.amount, moneyPrefix(currency))}
        </Text>
        {canCorrect && !reversed ? (
          <Pressable
            style={styles.correctButton}
            onPress={() => onCorrect(item)}
            accessibilityRole="button"
            accessibilityLabel={`Correct ${isCredit ? 'credit' : 'payment'}`}
          >
            <AppIcon name="edit" size={13} color="#4169e1" />
            <Text style={styles.correctButtonText}>Correct</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const canManageCustomers = user?.role === "OWNER" || user?.role === "MANAGER";

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<EntryKind | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [reversalItem, setReversalItem] = useState<HistoryItem | null>(null);
  const [reversalReason, setReversalReason] = useState("");
  const [reversalError, setReversalError] = useState<string | null>(null);
  const [reversing, setReversing] = useState(false);
  const [correctionDraft, setCorrectionDraft] = useState<HistoryItem | null>(null);
  const [correctionMode, setCorrectionMode] = useState(false);
  const [portalAccount, setPortalAccount] = useState<CustomerPortalAccount | null>(null);
  const [portalPassword, setPortalPassword] = useState("");
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalModal, setPortalModal] = useState(false);
  const [creatingPortal, setCreatingPortal] = useState(false);

  // One idempotency key per kind of entry, kept until that entry is saved.
  // A retry after a dropped connection reuses the key, so it cannot be recorded twice.
  const keysRef = useRef<Record<EntryKind, string>>({
    credit: "",
    payment: "",
  });
  function openForm(kind: EntryKind) {
    if (!keysRef.current[kind]) keysRef.current[kind] = Crypto.randomUUID();
    setIdempotencyKey(keysRef.current[kind]);
    setCorrectionMode(false);
    setForm(kind);
  }

  function startCorrection(item: HistoryItem) {
    setReversalItem(item);
    setReversalReason("");
    setReversalError(null);
  }

  const latest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latest.current;
    try {
      const [c, b, cr, p] = await Promise.all([
        api<{ customer: Customer }>(`/api/customers/${id}`),
        api<{ balance: Balance }>(`/api/customers/${id}/balance`),
        api<{ entries: CreditRow[] }>(
          `/api/credit-entries?customerId=${id}&limit=50`,
        ),
        api<{ payments: PaymentRow[] }>(
          `/api/payments?customerId=${id}&limit=50`,
        ),
      ]);
      const portal = canManageCustomers
        ? await api<{ account: CustomerPortalAccount | null }>(
          `/api/customer-accounts/for-customer/${id}`,
        )
        : null;
      if (requestId !== latest.current) return;

      const history: HistoryItem[] = [
        ...cr.entries.map((e) => ({
          id: e.id,
          kind: "credit" as const,
          amount: e.amount,
          date: e.entryDate,
          status: e.status,
          note: e.description,
          by: e.createdBy.fullName,
          reversalReason: e.reversalReason ?? null,
        })),
        ...p.payments.map((x) => ({
          id: x.id,
          kind: "payment" as const,
          amount: x.amount,
          date: x.paymentDate,
          status: x.status,
          note: METHOD_LABELS[x.method] ?? x.method,
          paymentMethod: x.method,
          by: x.createdBy.fullName,
          reversalReason: x.reversalReason ?? null,
        })),
      ].sort((a, b2) => (a.date < b2.date ? 1 : a.date > b2.date ? -1 : 0));

      setCustomer(c.customer);
      setBalance(b.balance);
      setItems(history);
      if (portal) setPortalAccount(portal.account);
      setError(null);
    } catch (err) {
      if (requestId !== latest.current) return;
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      if (requestId === latest.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [id, canManageCustomers]);

  useEffect(() => {
    void load();
  }, [load]);

  function openEdit() {
    if (!customer) return;
    setEditName(customer.name);
    setEditPhone(customer.phone);
    setEditNotes(customer.notes ?? "");
    setEditError(null);
    setEditing(true);
  }

  async function saveCustomer() {
    if (savingEdit) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const response = await api<{ customer: Customer }>(`/api/customers/${id}`, {
        method: "PATCH",
        body: {
          name: editName,
          phone: editPhone,
          notes: editNotes.trim() || null,
        },
      });
      setCustomer(response.customer);
      setEditing(false);
    } catch (err) {
      setEditError(
        err instanceof ApiError
          ? err.details?.join("\n") ?? err.message
          : "Could not update this customer. Please try again.",
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function createPortalAccount() {
    if (!customer || creatingPortal) return;
    if (portalPassword.length < 8 || portalPassword.length > 128) {
      setPortalError("Choose an initial password between 8 and 128 characters.");
      return;
    }
    setCreatingPortal(true);
    setPortalError(null);
    try {
      const result = await api<{ account: CustomerPortalAccount }>("/api/customer-accounts", {
        method: "POST",
        body: { customerId: customer.id, password: portalPassword },
      });
      setPortalAccount(result.account);
      setPortalModal(false);
      setPortalPassword("");
      Alert.alert(
        "Customer portal access created",
        `The customer signs in with ${result.account.business.name}, their registered phone number, and the initial password. Share the password privately.`,
      );
    } catch (err) {
      setPortalError(
        err instanceof ApiError
          ? err.details?.join("\n") ?? err.message
          : "Could not create customer portal access.",
      );
    } finally {
      setCreatingPortal(false);
    }
  }

  async function reverseAndCorrect() {
    if (!reversalItem || reversing) return;
    const reason = reversalReason.trim();
    if (reason.length < 5 || reason.length > 255) {
      setReversalError("Enter a reason between 5 and 255 characters.");
      return;
    }

    setReversing(true);
    setReversalError(null);
    try {
      const endpoint =
        reversalItem.kind === "payment" ? "payments" : "credit-entries";
      await api<unknown>(
        `/api/${endpoint}/${reversalItem.id}/reverse`,
        { method: "POST", body: { reason } },
      );

      const newKey = Crypto.randomUUID();
      keysRef.current[reversalItem.kind] = newKey;
      setIdempotencyKey(newKey);
      setCorrectionDraft(reversalItem);
      setCorrectionMode(true);
      setForm(reversalItem.kind);
      setReversalItem(null);
      setReversalReason("");
      void load();
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.details?.length
            ? err.details.join("\n")
            : err.message
          : "Could not reverse this entry. Please try again.";
      setReversalError(message);
    } finally {
      setReversing(false);
    }
  }

  function continueCorrection() {
    if (!correctionDraft) return;
    const kind = correctionDraft.kind;
    if (!keysRef.current[kind]) keysRef.current[kind] = Crypto.randomUUID();
    setIdempotencyKey(keysRef.current[kind]);
    setCorrectionMode(true);
    setForm(kind);
  }

  async function updateCustomerStatus(activate: boolean) {
    if (!customer || savingStatus) return;
    setSavingStatus(true);
    setStatusError(null);
    try {
      const action = activate ? "reactivate" : "deactivate";
      const response = await api<{ customer: Customer }>(
        `/api/customers/${id}/${action}`,
        { method: "PATCH" },
      );
      setCustomer(response.customer);
    } catch (err) {
      setStatusError(
        err instanceof ApiError
          ? err.message
          : `Could not ${activate ? "reactivate" : "deactivate"} this customer.`,
      );
    } finally {
      setSavingStatus(false);
    }
  }

  function confirmCustomerStatusChange() {
    if (!customer) return;
    const activate = !customer.isActive;
    Alert.alert(
      activate ? "Reactivate customer?" : "Deactivate customer?",
      activate
        ? "This customer will appear in the active customer list again."
        : "This removes the customer from the active list. Their payment and credit history will be kept.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: activate ? "Reactivate" : "Deactivate",
          style: activate ? "default" : "destructive",
          onPress: () => void updateCustomerStatus(activate),
        },
      ],
    );
  }

  function onRefresh() {
    setRefreshing(true);
    void load();
  }

  function onSaved() {
    if (form) keysRef.current[form] = ""; // next entry gets a fresh key
    setIdempotencyKey("");
    setForm(null);
    setCorrectionMode(false);
    setCorrectionDraft(null);
    void load();
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBack}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to customers"
        >
          <AppIcon name="back" size={21} color="#4169e1" />
        </Pressable>
        <View style={styles.topIdentity}>
          <View style={styles.topAvatar}>
            <Text style={styles.topAvatarText}>
              {customer?.name.trim().charAt(0).toUpperCase() ?? "?"}
            </Text>
          </View>
          <View style={styles.topCopy}>
            <Text style={styles.topEyebrow}>ACCOUNT</Text>
            <Text style={styles.topName} numberOfLines={1}>
              {customer?.name ?? "Customer"}
            </Text>
            {customer?.phone ? (
              <View style={styles.topPhoneRow}>
                <AppIcon name="phone" size={12} color="#829087" />
                <Text style={styles.topPhone} numberOfLines={1}>{customer.phone}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <Pressable
          style={styles.topEdit}
          onPress={openEdit}
          disabled={!customer || loading}
          accessibilityRole="button"
          accessibilityLabel="Edit customer details"
        >
          <AppIcon name="edit" size={19} color="#4169e1" />
          <Text style={styles.topEditText}>Edit</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 48 }} color="#147653" />
      ) : !customer || !balance ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error ?? "Customer not found."}</Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              void load();
            }}
          >
            <Text style={styles.retry}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <FlatList
            data={items}
            keyExtractor={(i) => `${i.kind}-${i.id}`}
            renderItem={({ item }) => (
              <HistoryRow
                item={item}
                currency={balance.currency}
                canCorrect={canManageCustomers}
                onCorrect={startCorrection}
              />
            )}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
            }
            contentContainerStyle={{ paddingBottom: 32 }}
            ListHeaderComponent={
              <View>
                <View style={styles.card}>
                  <View style={styles.balanceHeading}>
                    <Text style={styles.balanceLabel}>
                      {isPositive(balance.balance)
                        ? "Outstanding balance"
                        : balance.balance.startsWith("-")
                          ? "Customer credit"
                          : "Account settled"}
                    </Text>
                    {!customer.isActive ? (
                      <Text style={styles.badge}>Inactive</Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.balance,
                      isPositive(balance.balance) && styles.balanceOwes,
                      balance.balance.startsWith("-") && styles.balanceCredit,
                    ]}
                  >
                    {formatMoney(balance.balance, moneyPrefix(balance.currency))}
                  </Text>

                  <View style={styles.totals}>
                    <View style={styles.totalItem}>
                      <Text style={styles.totalLabel}>TOTAL CREDIT</Text>
                      <Text style={styles.totalText}>
                        {formatMoney(balance.totalCredit, moneyPrefix(balance.currency))}
                      </Text>
                    </View>
                    <View style={styles.totalDivider} />
                    <View style={styles.totalItem}>
                      <Text style={styles.totalLabel}>TOTAL PAID</Text>
                      <Text style={styles.totalText}>
                        {formatMoney(balance.totalPayments, moneyPrefix(balance.currency))}
                      </Text>
                    </View>
                  </View>
                </View>

                {customer.notes ? (
                  <View style={styles.noteCard}>
                    <Text style={styles.noteLabel}>ACCOUNT NOTE</Text>
                    <Text style={styles.notes}>{customer.notes}</Text>
                  </View>
                ) : null}
                <View style={styles.profileActions}>
                  <Pressable
                    style={styles.editProfileButton}
                    onPress={openEdit}
                    accessibilityRole="button"
                  >
                    <AppIcon name="edit" size={17} color="#4169e1" />
                    <Text style={styles.editProfileText}>Edit customer</Text>
                  </Pressable>
                  {canManageCustomers ? (
                    <Pressable
                      style={[
                        styles.statusButton,
                        customer.isActive ? styles.deactivateButton : styles.reactivateButton,
                      ]}
                      onPress={confirmCustomerStatusChange}
                      disabled={savingStatus}
                      accessibilityRole="button"
                    >
                      {savingStatus ? (
                        <ActivityIndicator
                          size="small"
                          color={customer.isActive ? "#b3483d" : "#4169e1"}
                        />
                      ) : (
                        <>
                          <AppIcon
                            name={customer.isActive ? "archive" : "person"}
                            size={17}
                            color={customer.isActive ? "#b3483d" : "#4169e1"}
                          />
                          <Text
                            style={[
                              styles.statusButtonText,
                              customer.isActive
                                ? styles.deactivateText
                                : styles.reactivateText,
                            ]}
                          >
                            {customer.isActive ? "Deactivate" : "Reactivate"}
                          </Text>
                        </>
                      )}
                    </Pressable>
                  ) : null}
                </View>
                {statusError ? (
                  <Text style={styles.statusError}>{statusError}</Text>
                ) : null}
                {canManageCustomers ? (
                  <Pressable
                    style={styles.portalButton}
                    onPress={() => {
                      if (portalAccount) {
                        Alert.alert(
                          "Customer portal access",
                          `Business name: ${portalAccount.business.name}\nRegistered phone: ${customer.phone}\n\nThe customer signs in using these details and their password.`,
                        );
                      } else {
                        setPortalError(null);
                        setPortalPassword("");
                        setPortalModal(true);
                      }
                    }}
                    disabled={!customer.isActive}
                    accessibilityRole="button"
                  >
                    <AppIcon name="person" size={17} color="#4169e1" />
                    <Text style={styles.portalButtonText}>
                      {portalAccount ? "Portal access active" : "Set up customer portal"}
                    </Text>
                  </Pressable>
                ) : null}
                {error ? <Text style={styles.inlineError}>{error}</Text> : null}

                {correctionDraft ? (
                  <View style={styles.correctionCard}>
                    <View style={styles.correctionCopy}>
                      <Text style={styles.correctionTitle}>Correction not finished</Text>
                      <Text style={styles.correctionDescription}>
                        The original entry is reversed. Save a replacement to finish correcting it.
                      </Text>
                    </View>
                    <Pressable
                      style={styles.continueButton}
                      onPress={continueCorrection}
                      accessibilityRole="button"
                    >
                      <Text style={styles.continueButtonText}>Continue</Text>
                    </Pressable>
                  </View>
                ) : null}

                <View style={styles.actions}>
                  <Pressable
                    style={[
                      styles.action,
                      styles.actionPay,
                      correctionDraft && styles.disabled,
                    ]}
                    onPress={() => openForm("payment")}
                    disabled={!!correctionDraft}
                  >
                    <AppIcon name="payments" size={18} color="#fff" />
                    <Text style={styles.actionText}>Payment</Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.action,
                      styles.actionCredit,
                      !customer.isActive && styles.disabled,
                      correctionDraft && styles.disabled,
                    ]}
                    onPress={() => openForm("credit")}
                    disabled={!customer.isActive || !!correctionDraft}
                  >
                    <AppIcon name="credit" size={18} color="#fff" />
                    <Text style={styles.actionText}>Add credit</Text>
                  </Pressable>
                </View>

                <View style={styles.historyHeading}>
                  <Text style={styles.sectionTitle}>Recent activity</Text>
                  <Text style={styles.historyCount}>{items.length} entries</Text>
                </View>
              </View>
            }
            ListEmptyComponent={
              <Text style={styles.empty}>No credit or payments yet.</Text>
            }
          />

          {form ? (
            <EntryForm
              kind={form}
              customerId={customer.id}
              customerName={customer.name}
              idempotencyKey={idempotencyKey}
              isCorrection={correctionMode}
              initialAmount={correctionMode ? correctionDraft?.amount : undefined}
              initialNote={
                correctionMode && correctionDraft?.kind === "credit"
                  ? correctionDraft.note ?? ""
                  : undefined
              }
              initialMethod={
                correctionMode && correctionDraft?.kind === "payment"
                  ? correctionDraft.paymentMethod
                  : undefined
              }
              onClose={() => {
                setForm(null);
                setCorrectionMode(false);
              }}
              onSaved={onSaved}
            />
          ) : null}
        </>
      )}

      {editing && customer ? (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => setEditing(false)}
        >
          <KeyboardAvoidingView
            style={styles.editOverlay}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setEditing(false)}
              accessibilityRole="button"
              accessibilityLabel="Close edit customer"
            />
            <View style={styles.editSheet}>
              <View style={styles.editHandle} />
              <View style={styles.editHeading}>
                <View>
                  <Text style={styles.editEyebrow}>CUSTOMER PROFILE</Text>
                  <Text style={styles.editTitle}>Edit details</Text>
                </View>
                <Pressable
                  style={styles.closeButton}
                  onPress={() => setEditing(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <AppIcon name="close" size={19} color="#526158" />
                </Pressable>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled">
                <Text style={styles.inputLabel}>Full name</Text>
                <TextInput
                  style={styles.editInput}
                  value={editName}
                  onChangeText={setEditName}
                  autoCapitalize="words"
                  autoCorrect={false}
                  maxLength={120}
                  returnKeyType="next"
                />
                <Text style={styles.inputLabel}>Phone number</Text>
                <TextInput
                  style={styles.editInput}
                  value={editPhone}
                  onChangeText={setEditPhone}
                  keyboardType="phone-pad"
                  maxLength={24}
                />
                <Text style={styles.inputLabel}>Notes</Text>
                <TextInput
                  style={[styles.editInput, styles.editNotes]}
                  value={editNotes}
                  onChangeText={setEditNotes}
                  maxLength={500}
                  multiline
                  textAlignVertical="top"
                  placeholder="Optional account notes"
                  placeholderTextColor="#9aa69e"
                />
                {editError ? (
                  <View style={styles.editErrorBox}>
                    <Text style={styles.editErrorText}>{editError}</Text>
                  </View>
                ) : null}
                <View style={styles.editActions}>
                  <Pressable
                    style={styles.cancelButton}
                    onPress={() => setEditing(false)}
                    disabled={savingEdit}
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.saveButton, savingEdit && styles.disabled]}
                    onPress={() => void saveCustomer()}
                    disabled={savingEdit}
                  >
                    {savingEdit ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.saveText}>Save changes</Text>
                    )}
                  </Pressable>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}

      {portalModal && customer ? (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (!creatingPortal) setPortalModal(false);
          }}
        >
          <KeyboardAvoidingView
            style={styles.editOverlay}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => {
                if (!creatingPortal) setPortalModal(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="Close portal setup"
            />
            <View style={styles.editSheet}>
              <View style={styles.editHandle} />
              <View style={styles.editHeading}>
                <View style={styles.reversalHeadingCopy}>
                  <Text style={styles.editEyebrow}>CUSTOMER SELF-SERVICE</Text>
                  <Text style={styles.editTitle}>Set up portal access</Text>
                </View>
                <Pressable
                  style={styles.closeButton}
                  onPress={() => setPortalModal(false)}
                  disabled={creatingPortal}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <AppIcon name="close" size={19} color="#526158" />
                </Pressable>
              </View>
              <Text style={styles.reversalDescription}>
                Set an initial password for {customer.name}. Share it privately. They will sign in using their phone number and the business ID.
              </Text>
              <Text style={styles.inputLabel}>Initial password</Text>
              <TextInput
                style={styles.editInput}
                value={portalPassword}
                onChangeText={(value) => {
                  setPortalPassword(value);
                  setPortalError(null);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={128}
                editable={!creatingPortal}
              />
              {portalError ? (
                <View style={styles.editErrorBox}>
                  <Text style={styles.editErrorText}>{portalError}</Text>
                </View>
              ) : null}
              <View style={styles.editActions}>
                <Pressable
                  style={styles.cancelButton}
                  onPress={() => setPortalModal(false)}
                  disabled={creatingPortal}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.saveButton, creatingPortal && styles.disabled]}
                  onPress={() => void createPortalAccount()}
                  disabled={creatingPortal}
                >
                  {creatingPortal ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.saveText}>Create access</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}

      {reversalItem ? (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (!reversing) setReversalItem(null);
          }}
        >
          <KeyboardAvoidingView
            style={styles.editOverlay}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => {
                if (!reversing) setReversalItem(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Close correction"
            />
            <View style={styles.editSheet}>
              <View style={styles.editHandle} />
              <View style={styles.editHeading}>
                <View style={styles.reversalHeadingCopy}>
                  <Text style={styles.editEyebrow}>AUDITED CORRECTION</Text>
                  <Text style={styles.editTitle}>Correct this entry?</Text>
                </View>
                <Pressable
                  style={styles.closeButton}
                  onPress={() => setReversalItem(null)}
                  disabled={reversing}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <AppIcon name="close" size={19} color="#526158" />
                </Pressable>
              </View>
              <Text style={styles.reversalDescription}>
                The original {reversalItem.kind} of{" "}
                {formatMoney(reversalItem.amount, moneyPrefix(balance?.currency ?? ""))}{" "}
                will be reversed, not erased. You can then save a corrected replacement.
                This action requires a reason.
              </Text>
              <Text style={styles.inputLabel}>Reason for reversal</Text>
              <TextInput
                style={[styles.editInput, styles.reversalReasonInput]}
                value={reversalReason}
                onChangeText={(value) => {
                  setReversalReason(value);
                  setReversalError(null);
                }}
                maxLength={255}
                multiline
                textAlignVertical="top"
                placeholder="For example: entered the wrong amount"
                placeholderTextColor="#9aa69e"
                editable={!reversing}
              />
              {reversalError ? (
                <View style={styles.editErrorBox}>
                  <Text style={styles.editErrorText}>{reversalError}</Text>
                </View>
              ) : null}
              <View style={styles.editActions}>
                <Pressable
                  style={styles.cancelButton}
                  onPress={() => setReversalItem(null)}
                  disabled={reversing}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.saveButton, reversing && styles.disabled]}
                  onPress={() => void reverseAndCorrect()}
                  disabled={reversing}
                >
                  {reversing ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.saveText}>Reverse & continue</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7f5" },
  topBar: {
    minHeight: 78,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#f9fbf9",
    borderBottomWidth: 1,
    borderBottomColor: "#edf0ed",
  },
  topBack: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "#edf4ef",
    alignItems: "center",
    justifyContent: "center",
  },
  topIdentity: { flex: 1, flexDirection: "row", alignItems: "center", marginLeft: 12 },
  topAvatar: {
    width: 43,
    height: 43,
    borderRadius: 15,
    backgroundColor: "#dfe6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  topAvatarText: { color: "#147653", fontSize: 18, fontWeight: "800" },
  topCopy: { flex: 1, marginLeft: 11 },
  topEyebrow: { color: "#8a9a90", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  topName: { color: "#193126", fontSize: 16, fontWeight: "800", marginTop: 1 },
  topPhoneRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  topPhone: { color: "#829087", fontSize: 11 },
  topEdit: {
    minWidth: 70,
    height: 40,
    borderRadius: 14,
    backgroundColor: "#e5f1e9",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: 10,
    marginLeft: 8,
  },
  topEditText: { color: "#4169e1", fontSize: 12, fontWeight: "700" },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  errorText: { color: "#c0392b", textAlign: "center" },
  retry: { color: "#0a7c5a", fontWeight: "700", fontSize: 16 },
  card: {
    backgroundColor: "#fff",
    margin: 16,
    marginBottom: 12,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e8ede9",
    shadowColor: "#14291d",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.035,
    shadowRadius: 7,
    elevation: 1,
  },
  balanceHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  notes: {
    color: "#68776e",
    fontSize: 13,
    lineHeight: 19,
  },
  noteCard: {
    backgroundColor: "#fff",
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 15,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#e8ede9",
  },
  noteLabel: { color: "#91a097", fontSize: 9, fontWeight: "800", letterSpacing: 0.9, marginBottom: 6 },
  profileActions: {
    flexDirection: "row",
    gap: 9,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  editProfileButton: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#eef2ff",
    borderRadius: 13,
  },
  editProfileText: { color: "#4169e1", fontSize: 13, fontWeight: "700" },
  statusButton: {
    flex: 1,
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 13,
    borderWidth: 1,
  },
  deactivateButton: { backgroundColor: "#fff6f4", borderColor: "#f2ded9" },
  reactivateButton: { backgroundColor: "#eef2ff", borderColor: "#d7ddff" },
  statusButtonText: { fontSize: 13, fontWeight: "700" },
  deactivateText: { color: "#b3483d" },
  reactivateText: { color: "#4169e1" },
  statusError: { color: "#b63e32", fontSize: 12, marginHorizontal: 18, marginBottom: 8 },
  portalButton: {
    minHeight: 45,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#d7ddff",
    borderRadius: 13,
    marginHorizontal: 16,
    marginBottom: 13,
  },
  portalButtonText: { color: "#4169e1", fontSize: 13, fontWeight: "700" },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "#fff1ef",
    color: "#b63e32",
    fontSize: 12,
    fontWeight: "600",
  },
  balanceLabel: { fontSize: 12, color: "#829087", fontWeight: "700" },
  balance: { fontSize: 36, fontWeight: "800", color: "#536158", marginTop: 2 },
  balanceOwes: { color: "#b84b3e" },
  balanceCredit: { color: "#147653" },
  totals: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#edf0ed",
  },
  totalItem: { flex: 1, gap: 5 },
  totalLabel: { color: "#93a097", fontSize: 10, fontWeight: "800", letterSpacing: 0.7 },
  totalText: { fontSize: 15, color: "#33443a", fontWeight: "700" },
  totalDivider: { width: 1, height: 32, backgroundColor: "#e8ede9", marginHorizontal: 14 },
  inlineError: { color: "#b63e32", marginHorizontal: 16, marginBottom: 8 },
  actions: { flexDirection: "row", gap: 10, marginHorizontal: 16 },
  action: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  actionPay: { backgroundColor: "#147653" },
  actionCredit: { backgroundColor: "#20392d" },
  actionText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  disabled: { opacity: 0.35 },
  sectionTitle: {
    marginHorizontal: 16,
    marginTop: 22,
    marginBottom: 10,
    fontSize: 16,
    fontWeight: "800",
    color: "#24372d",
  },
  historyHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginRight: 16,
  },
  historyCount: { color: "#93a097", fontSize: 12, fontWeight: "600", marginTop: 12 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    marginHorizontal: 16,
    marginBottom: 9,
    padding: 14,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#edf0ed",
  },
  rowInfo: { flex: 1, paddingRight: 12, gap: 2 },
  rowRight: { alignItems: "flex-end", gap: 8 },
  rowTitle: { fontSize: 15, fontWeight: "700", color: "#25382d" },
  rowSub: { fontSize: 12, color: "#89958d" },
  rowReason: { fontSize: 12, color: "#b63e32" },
  correctButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#eef2ff",
  },
  correctButtonText: { color: "#4169e1", fontSize: 11, fontWeight: "700" },
  amount: { fontSize: 15, fontWeight: "800" },
  amountCredit: { color: "#b84b3e" },
  amountPayment: { color: "#147653" },
  amountReversed: { color: "#aab", textDecorationLine: "line-through" },
  empty: { textAlign: "center", color: "#859188", marginTop: 24, fontSize: 14 },
  correctionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff8e9",
    borderColor: "#f1e3be",
    borderWidth: 1,
    borderRadius: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 13,
  },
  correctionCopy: { flex: 1, gap: 3 },
  correctionTitle: { color: "#665126", fontSize: 13, fontWeight: "800" },
  correctionDescription: { color: "#7b6330", fontSize: 12, lineHeight: 17 },
  continueButton: {
    backgroundColor: "#4169e1",
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  continueButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  editOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(11, 25, 18, 0.45)",
  },
  editSheet: {
    maxHeight: "90%",
    backgroundColor: "#fff",
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    paddingHorizontal: 21,
    paddingTop: 10,
    paddingBottom: 28,
  },
  editHandle: {
    width: 38,
    height: 4,
    borderRadius: 3,
    backgroundColor: "#d7dfd9",
    alignSelf: "center",
    marginBottom: 18,
  },
  editHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  reversalHeadingCopy: { flex: 1 },
  reversalDescription: {
    color: "#68776e",
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 17,
  },
  reversalReasonInput: { minHeight: 82 },
  editEyebrow: { color: "#779184", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  editTitle: { color: "#1d3327", fontSize: 21, fontWeight: "800", marginTop: 3 },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#f1f5f2",
    alignItems: "center",
    justifyContent: "center",
  },
  inputLabel: { color: "#32463a", fontSize: 13, fontWeight: "700", marginBottom: 7 },
  editInput: {
    backgroundColor: "#f8faf8",
    borderColor: "#e2e8e3",
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#1d3025",
    fontSize: 16,
    marginBottom: 15,
  },
  editNotes: { minHeight: 86 },
  editErrorBox: {
    backgroundColor: "#fff1ef",
    borderRadius: 12,
    padding: 11,
    marginBottom: 13,
  },
  editErrorText: { color: "#b63e32", fontSize: 13, lineHeight: 19 },
  editActions: { flexDirection: "row", gap: 10, marginTop: 3, marginBottom: 8 },
  cancelButton: {
    flex: 1,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eef3ef",
    borderRadius: 14,
  },
  cancelText: { color: "#526158", fontSize: 14, fontWeight: "700" },
  saveButton: {
    flex: 1.4,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#147653",
    borderRadius: 14,
  },
  saveText: { color: "#fff", fontSize: 14, fontWeight: "700" },
});
