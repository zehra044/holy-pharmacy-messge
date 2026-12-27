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