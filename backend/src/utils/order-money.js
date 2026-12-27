import { Prisma } from '@prisma/client';

export function calculateInvoiceTotal(items) {
  return items.reduce((total, item) => {
    const lineAmount = new Prisma.Decimal(item.quantity)
      .mul(item.unitPrice)
      .toDecimalPlaces(2);
    return total.plus(lineAmount);
  }, new Prisma.Decimal(0)).toFixed(2);
}
