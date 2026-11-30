import type {
  DiscountType,
  InvoiceItem,
  PricingMode,
  TaxMode,
  TaxTreatment,
} from '../types';

/** Convert rupee amount to integer paise for exact financial arithmetic. */
export function toPaise(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100);
}

/** Convert integer paise back to 2-decimal rupee number. */
export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function round2(n: number): number {
  return fromPaise(toPaise(n));
}

export function formatINR(amount: number, showDecimals = false): string {
  const num = Number(amount || 0);
  const hasFraction = Math.abs(num - Math.round(num)) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

/** Format number in classic Indian bill style like "11,200/-" or "11,200.50/-". */
export function formatBillAmount(amount: number): string {
  const num = Number(amount || 0);
  const hasFraction = Math.abs(num - Math.round(num)) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
  return `${formatted}/-`;
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoDate;
}

export interface ComputedInvoiceTotals {
  items: InvoiceItem[];
  subtotal: number;
  discountAmount: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstTotal: number;
  additionalCharges: number;
  roundOff: number;
  totalAmount: number;
  amountInWords: string;
}

export function calculateLineItem(
  item: {
    id: string;
    sort_order: number;
    product_id?: string | null;
    description: string;
    quantity: number;
    unit: string;
    rate: number;
    gst_rate: number;
    tax_treatment: TaxTreatment;
  },
  pricingMode: PricingMode,
  taxMode: TaxMode
): InvoiceItem {
  const qty = Math.max(0, Number(item.quantity || 0));
  const rate = Math.max(0, Number(item.rate || 0));
  const grossPaise = Math.round(qty * toPaise(rate));

  const effectiveGstRate =
    taxMode === 'none' || item.tax_treatment !== 'taxable'
      ? 0
      : Math.max(0, Number(item.gst_rate || 0));

  let taxablePaise = grossPaise;
  let gstPaise = 0;

  if (effectiveGstRate > 0) {
    if (pricingMode === 'inclusive') {
      taxablePaise = Math.round((grossPaise * 100) / (100 + effectiveGstRate));
      gstPaise = grossPaise - taxablePaise;
    } else {
      taxablePaise = grossPaise;
      gstPaise = Math.round((taxablePaise * effectiveGstRate) / 100);
    }
  }

  return {
    ...item,
    quantity: qty,
    rate: round2(rate),
    gst_rate: Number(item.gst_rate || 0),
    taxable_amount: fromPaise(taxablePaise),
    gst_amount: fromPaise(gstPaise),
    line_total: fromPaise(taxablePaise + gstPaise),
  };
}

export function calculateInvoiceTotals(params: {
  items: Array<{
    id: string;
    sort_order: number;
    product_id?: string | null;
    description: string;
    quantity: number;
    unit: string;
    rate: number;
    gst_rate: number;
    tax_treatment: TaxTreatment;
  }>;
  pricingMode: PricingMode;
  taxMode: TaxMode;
  discountType: DiscountType;
  discountValue: number;
  additionalCharges: number;
  autoRoundOff: boolean;
  manualRoundOff: number;
}): ComputedInvoiceTotals {
  const computedItems = params.items.map((it, idx) =>
    calculateLineItem({ ...it, sort_order: idx + 1 }, params.pricingMode, params.taxMode)
  );

  // Subtotal is sum of pre-tax line amounts (taxable_amount for each line)
  const subtotalPaise = computedItems.reduce((acc, it) => acc + toPaise(it.taxable_amount), 0);
  const rawGstPaise = computedItems.reduce((acc, it) => acc + toPaise(it.gst_amount), 0);

  let discountPaise = 0;
  const rawDiscVal = Math.max(0, Number(params.discountValue || 0));
  if (params.discountType === 'percent') {
    const pct = Math.min(100, rawDiscVal);
    discountPaise = Math.round((subtotalPaise * pct) / 100);
  } else {
    discountPaise = Math.min(subtotalPaise, toPaise(rawDiscVal));
  }

  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);

  // Proportionally scale GST if invoice-level discount is applied
  let finalGstPaise = rawGstPaise;
  if (subtotalPaise > 0 && discountPaise > 0 && rawGstPaise > 0) {
    finalGstPaise = Math.round((rawGstPaise * taxablePaise) / subtotalPaise);
  }

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (params.taxMode === 'cgst_sgst' && finalGstPaise > 0) {
    cgstPaise = Math.floor(finalGstPaise / 2);
    sgstPaise = finalGstPaise - cgstPaise;
  } else if (params.taxMode === 'igst' && finalGstPaise > 0) {
    igstPaise = finalGstPaise;
  }

  const additionalPaise = Math.max(0, toPaise(Number(params.additionalCharges || 0)));
  const preRoundPaise = taxablePaise + finalGstPaise + additionalPaise;

  let roundOffPaise = 0;
  if (params.autoRoundOff) {
    const nearestRupeePaise = Math.round(preRoundPaise / 100) * 100;
    roundOffPaise = nearestRupeePaise - preRoundPaise;
  } else {
    roundOffPaise = toPaise(Number(params.manualRoundOff || 0));
  }

  const totalPaise = Math.max(0, preRoundPaise + roundOffPaise);
  const totalAmount = fromPaise(totalPaise);

  return {
    items: computedItems,
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(discountPaise),
    taxableValue: fromPaise(taxablePaise),
    cgstAmount: fromPaise(cgstPaise),
    sgstAmount: fromPaise(sgstPaise),
    igstAmount: fromPaise(igstPaise),
    gstTotal: fromPaise(finalGstPaise),
    additionalCharges: fromPaise(additionalPaise),
    roundOff: fromPaise(roundOffPaise),
    totalAmount,
    amountInWords: numberToIndianCurrencyWords(totalAmount),
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function intToIndianWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore > 0) parts.push(`${intToIndianWords(crore)} Crore`);

  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`);

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`);

  const hundred = Math.floor(n / 100);
  n %= 100;
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);

  if (n > 0) parts.push(twoDigitWords(n));

  return parts.join(' ').trim();
}

export function numberToIndianCurrencyWords(amount: number): string {
  const paiseTotal = Math.max(0, toPaise(amount));
  const rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;

  if (rupees === 0 && paise === 0) {
    return 'Rupees Zero Only';
  }
  const rupeePart = rupees > 0 ? `Rupees ${intToIndianWords(rupees)}` : '';
  const paisePart = paise > 0 ? `${twoDigitWords(paise)} Paise` : '';

  if (rupeePart && paisePart) {
    return `${rupeePart} and ${paisePart} Only`;
  }
  return `${rupeePart || paisePart} Only`;
}
