export type Customer = {
  id: string;
  name: string;
  phone: string;
  notes: string | null;
  isActive: boolean;
  balance: string; // text like "15.00", negative = customer has credit with us
};

export type CustomerPage = {
  customers: Customer[];
  page: number;
  limit: number;
  total: number;
};

export type Balance = {
  customerId: string;
  currency: string;
  totalCredit: string;
  totalPayments: string;
  balance: string;
};

export type HistoryItem = {
  id: string;
  kind: 'credit' | 'payment';
  amount: string;
  date: string;
  status: 'POSTED' | 'REVERSED';
  note: string | null;
  paymentMethod?: string;
  by: string;
  reversalReason: string | null;
};

export type OrderType = 'REQUEST' | 'ALREADY_TAKEN';
export type OrderStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'FULFILLED'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELLED';

export type CustomerOrderItem = {
  id: string;
  productName: string;
  quantity: string;
  expectedUnitPrice: string | null;
  confirmedUnitPrice: string | null;
  notes: string | null;
};

export type CustomerOrder = {
  id: string;
  businessId: string;
  customerId: string;
  type: OrderType;
  status: OrderStatus;
  invoiceNumber: string | null;
  notes: string | null;
  rejectionReason: string | null;
  collectionDate: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  fulfilledAt: string | null;
  totalAmount: string | null;
  business?: { name: string; currency: string };
  customer?: { id: string; name: string; phone: string };
  reviewedBy?: { id: string; fullName: string } | null;
  items: CustomerOrderItem[];
  creditEntry: { id: string; status: 'POSTED' | 'REVERSED'; amount: string } | null;
};

export type CustomerWorkspaceInvoice = {
  id: string;
  invoiceNumber: string | null;
  notes: string | null;
  collectionDate: string;
  amount: string;
  totalAmount: string;
  paidAmount?: string;
  remainingAmount?: string;
  status: 'POSTED' | 'REVERSED';
  reversedAt: string | null;
  reversalReason: string | null;
  submittedAt: string;
  items: {
    id: string;
    productName: string;
    quantity: string;
    unitPrice: string | null;
    notes: string | null;
  }[];
};

export type CustomerWorkspaceProduct = {
  id: string;
  name: string;
  lastUnitPrice: string | null;
  stockQuantity: string;
};

export type CustomerWorkspacePayment = {
  id: string;
  receiptNumber: string | null;
  amount: string;
  method: string;
  paymentDate: string;
  status: 'POSTED' | 'REVERSED';
  reversalReason: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  createdBy: { fullName: string };
  createdAt: string;
};
