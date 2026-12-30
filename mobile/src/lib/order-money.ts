type PricedOrderItem = {
  quantity: string;
  expectedUnitPrice: string | null;
};

function parseQuantityMilli(quantity: string): bigint | null {
  if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(quantity)) return null;
  if (quantity.startsWith('.')) quantity = `0${quantity}`;
  const [whole, fraction = ''] = quantity.split('.');
  const value = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0') || '0');
  return value > 0n ? value : null;
}

function parsePriceCents(price: string | null): bigint | null {
  if (!price || !/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(price)) return null;
  if (price.startsWith('.')) price = `0${price}`;
  const [whole, fraction = ''] = price.split('.');
  const value = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0');
  return value > 0n ? value : null;
}

function formatCents(cents: bigint): string {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

export function calculateLineAmount(quantity: string, unitPrice: string | null): string | null {
  const quantityMilli = parseQuantityMilli(quantity);
  const priceCents = parsePriceCents(unitPrice);
  if (quantityMilli === null || priceCents === null) return null;
  return formatCents((quantityMilli * priceCents + 500n) / 1000n);
}

export function calculateExpectedOrderTotal(items: PricedOrderItem[]): string | null {
  if (items.length === 0) return null;
  let totalCents = 0n;
  for (const item of items) {
    const quantityMilli = parseQuantityMilli(item.quantity);
    const priceCents = parsePriceCents(item.expectedUnitPrice);
    if (quantityMilli === null || priceCents === null) return null;
    totalCents += (quantityMilli * priceCents + 500n) / 1000n;
  }
  return formatCents(totalCents);
}
