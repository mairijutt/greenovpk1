export interface LooseEggSaleLike {
  type?: string;
  head?: string;
  category?: string;
  amount?: number;
  totalAmount?: number;
  quantity?: number;
  itemsSold?: number;
  isGift?: boolean;
  isLooseSale?: boolean;
  paymentMethod?: string;
  flockId?: string | number;
  flockName?: string;
  flock?: string;
  date?: string;
  saleDate?: string;
  rawDate?: string;
}

export function isGiftSaleRecord(sale: any): boolean {
  if (!sale) return false;
  if (sale.type && sale.type !== 'Income') return false;
  const head = String(sale.head || sale.category || '').toUpperCase();
  return (
    Boolean(sale.isGift) ||
    String(sale.paymentMethod || '').toLowerCase() === 'gift' ||
    (head.includes('EGG') &&
      Number(sale.amount ?? sale.totalAmount ?? 0) === 0 &&
      Number(sale.quantity ?? sale.itemsSold ?? 0) > 0)
  );
}

export function isLooseEggSaleRecord(sale: any): boolean {
  if (!sale) return false;
  if (sale.type && sale.type !== 'Income') return false;
  if (isGiftSaleRecord(sale)) return false;
  return Boolean(sale.isLooseSale);
}

export function getLooseEggSaleQuantity(sale: any): number {
  return Math.max(0, Number(sale?.quantity ?? sale?.itemsSold) || 0);
}

export function matchesUnitScope(
  record: { flockId?: string | number; flockName?: string; flock?: string },
  selectedUnit?: string
): boolean {
  if (!selectedUnit || selectedUnit === 'all') return true;
  const target = selectedUnit.trim().toLowerCase();
  const fid = String(record?.flockId ?? '').trim().toLowerCase();
  const fname = String(record?.flockName || record?.flock || '').trim().toLowerCase();
  if (target === '8' || target === 'unit 1' || target === 'shed 1') {
    return fid === '8' || fname.includes('unit 1') || fname === 'shed 1';
  }
  if (target === '9' || target === 'unit 2' || target === 'shed 2') {
    return fid === '9' || fname.includes('unit 2') || fname === 'shed 2';
  }
  if (target === '10' || target === 'unit 3' || target === 'shed 3') {
    return fid === '10' || fname.includes('unit 3') || fname === 'shed 3';
  }
  return fid === target || fname === target || fname.includes(target);
}

export function sumLooseEggsSold(
  sales: LooseEggSaleLike[],
  options?: {
    selectedUnit?: string;
    fromDate?: string;
    toDate?: string;
  }
): number {
  const { selectedUnit = 'all', fromDate = '', toDate = '' } = options || {};
  let total = 0;
  for (const s of sales) {
    if (!isLooseEggSaleRecord(s)) continue;
    if (!matchesUnitScope(s, selectedUnit)) continue;
    const rawDate = String(s.rawDate || s.date || s.saleDate || '').slice(0, 10);
    if (fromDate && rawDate && rawDate < fromDate) continue;
    if (toDate && rawDate && rawDate > toDate) continue;
    total += getLooseEggSaleQuantity(s);
  }
  return total;
}
