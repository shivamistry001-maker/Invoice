export type TaxTreatment = 'non_gst' | 'taxable' | 'exempt';
export type PricingMode = 'exclusive' | 'inclusive';
export type TaxMode = 'none' | 'cgst_sgst' | 'igst';
export type DiscountType = 'percent' | 'fixed';
export type PaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
}

export interface BusinessProfile {
  id: string;
  business_name: string;
  address: string;
  mobile: string;
  email: string;
  signature_name: string;
  gstin: string;
  pan: string;
  state: string;
  bank_details: string;
  upi_id: string;
  logo_data_url: string;
  signature_data_url: string;
  default_payment_terms: string;
  default_warranty_terms: string;
  updated_at?: string;
}

export interface Customer {
  id: string;
  company_name: string;
  contact_person: string;
  mobile: string;
  email: string;
  address: string;
  gstin: string;
  state: string;
  notes: string;
  created_at?: string;
  updated_at?: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  default_rate: number;
  gst_rate: number;
  tax_treatment: TaxTreatment;
  unit: string;
  sku: string;
  category: string;
  created_at?: string;
  updated_at?: string;
}

export interface InvoiceItem {
  id: string;
  sort_order: number;
  product_id?: string | null;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  gst_rate: number;
  tax_treatment: TaxTreatment;
  taxable_amount: number;
  gst_amount: number;
  line_total: number;
}

export interface PaymentRecord {
  id: string;
  invoice_id: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  transaction_ref: string;
  notes: string;
  created_at?: string;
}

export interface InvoiceTerm {
  label: string;
  text: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_id?: string | null;
  customer_company_name: string;
  customer_contact_person: string;
  customer_mobile: string;
  customer_email: string;
  customer_address: string;
  customer_gstin: string;
  customer_state: string;
  lr_no: string;
  transport_name: string;
  eway_bill_no: string;
  eway_bill_valid_upto: string;
  pricing_mode: PricingMode;
  tax_mode: TaxMode;
  discount_type: DiscountType;
  discount_value: number;
  additional_charges: number;
  additional_charges_label: string;
  round_off: number;
  auto_round_off: boolean;
  subtotal: number;
  discount_amount: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  gst_total: number;
  total_amount: number;
  amount_in_words: string;
  paid_amount: number;
  outstanding_amount: number;
  payment_status: PaymentStatus;
  bank_details: string;
  terms: InvoiceTerm[];
  notes: string;
  template_id?: string | null;
  items: InvoiceItem[];
  payments: PaymentRecord[];
  created_at?: string;
  updated_at?: string;
}

export interface TemplateConfig {
  businessName: string;
  addressLabel: string;
  addressText: string;
  mobileLabel: string;
  mobileText: string;
  emailLabel: string;
  emailText: string;
  companyLabel: string;
  contactLabel: string;
  invoiceNoLabel: string;
  dateLabel: string;
  lrNoLabel: string;
  transportLabel: string;
  ewayBillLabel: string;
  validUptoLabel: string;
  colSrNo: string;
  colDescription: string;
  colGst: string;
  colQuantity: string;
  colRate: string;
  colMou: string;
  colAmount: string;
  netBillLabel: string;
  totalLabel: string;
  taxableValueLabel: string;
  centralRateLabel: string;
  centralAmountLabel: string;
  stateTaxLabel: string;
  stateRateLabel: string;
  stateAmountLabel: string;
  bankDetailsLabel: string;
  bankDetailsText: string;
  termsHeading: string;
  term1Label: string;
  term1Text: string;
  term2Label: string;
  term2Text: string;
  signatureName: string;
  showLrNo: boolean;
  showTransport: boolean;
  showEwayBill: boolean;
  showGstColumn: boolean;
  showMouColumn: boolean;
  showTaxSummary: boolean;
  showBankDetails: boolean;
  showTerms: boolean;
  headerShadeHex: string;
  borderColorHex: string;
  fontSizePt: number;
}

export interface WordTemplate {
  id: string;
  name: string;
  is_default: boolean;
  docx_base64: string;
  config: TemplateConfig;
  updated_at?: string;
}

export interface InvoiceNumbering {
  id: string;
  prefix: string;
  include_year: boolean;
  separator: string;
  next_seq: number;
  pad_length: number;
  previewNext: string;
}

export type AppTab = 'home' | 'invoices' | 'create' | 'customers' | 'more';
export type MoreSubPage = 'menu' | 'products' | 'template-editor' | 'settings' | 'backup';
