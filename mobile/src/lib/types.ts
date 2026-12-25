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