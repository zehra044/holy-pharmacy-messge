// Display helpers only. No arithmetic: amounts stay as text.

export function formatMoney(amount: string, symbol = '$'): string {
  const negative = amount.startsWith('-');
  const digits = negative ? amount.slice(1) : amount;
  const [whole, fraction = '00'] = digits.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${symbol}${grouped}.${fraction.padEnd(2, '0')}`;
}

// True when the customer owes money (the balance is above zero).
export function isPositive(amount: string): boolean {
  return !amount.startsWith('-') && /[1-9]/.test(amount);
}