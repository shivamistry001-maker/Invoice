import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  FileText,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  BusinessProfile,
  Customer,
  DiscountType,
  Invoice,
  InvoiceItem,
  InvoiceNumbering,
  InvoiceTerm,
  PricingMode,
  Product,
  TaxMode,
  TaxTreatment,
  TemplateConfig,
} from '../types';
import { calculateInvoiceTotals, formatINR } from '../utils/calculations';
import { idbSet } from '../utils/offlineDb';
import { useKeyboardOpen, usePrefersReducedMotion } from '../utils/uiHooks';
import { BottomSheet } from './BottomSheet';
import { InvoicePaperPreview } from './InvoicePaperPreview';

export interface InvoiceDraftState {
  id?: string;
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
  auto_round_off: boolean;
  manual_round_off: number;
  bank_details: string;
  terms: InvoiceTerm[];
  notes: string;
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
}

interface InvoiceCreatorProps {
  initialDraft?: Partial<InvoiceDraftState> | null;
  customers: Customer[];
  products: Product[];
  businessProfile: BusinessProfile;
  templateConfig: TemplateConfig;
  numbering: InvoiceNumbering;
  onCancel: () => void;
  onSaveCustomer: (customer: Partial<Customer>) => Promise<Customer>;
  onSaveInvoice: (invoice: Partial<Invoice>) => Promise<Invoice>;
  onDownloadWord: (invoice: Invoice) => Promise<void>;
  onDownloadPdf: (invoice: Invoice) => Promise<void>;
  onShareWhatsApp: (invoice: Invoice) => Promise<void>;
}

const STEPS = [
  { id: 1, label: 'Customer' },
  { id: 2, label: 'Details' },
  { id: 3, label: 'Items' },
  { id: 4, label: 'Tax & Total' },
  { id: 5, label: 'Preview' },
];

const QUICK_UNITS = ['PCS', 'M', 'JOB', 'NOS', 'SET', 'BOX', 'KG', '-'];

export const InvoiceCreator: React.FC<InvoiceCreatorProps> = ({
  initialDraft,
  customers,
  products,
  businessProfile,
  templateConfig,
  numbering,
  onCancel,
  onSaveCustomer,
  onSaveInvoice,
  onDownloadWord,
  onDownloadPdf,
  onShareWhatsApp,
}) => {
  const [step, setStep] = useState<number>(initialDraft?.customer_company_name ? 2 : 1);
  const [stepDir, setStepDir] = useState<'next' | 'prev'>('next');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);
  const [custSearch, setCustSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [removingItemIds, setRemovingItemIds] = useState<Record<string, boolean>>({});
  const [lastAddedItemId, setLastAddedItemId] = useState<string | null>(null);
  const keyboardOpen = useKeyboardOpen();
  const reducedMotion = usePrefersReducedMotion();

  const goToStep = (target: number) => {
    const clamped = Math.max(1, Math.min(5, target));
    if (clamped === step) return;
    setStepDir(clamped > step ? 'next' : 'prev');
    setStep(clamped);
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  const [draft, setDraft] = useState<InvoiceDraftState>(() => ({
    id: initialDraft?.id,
    invoice_number: initialDraft?.invoice_number || numbering?.previewNext || 'LS-2026-001',
    invoice_date: initialDraft?.invoice_date || new Date().toISOString().slice(0, 10),
    customer_id: initialDraft?.customer_id ?? null,
    customer_company_name: initialDraft?.customer_company_name || '',
    customer_contact_person: initialDraft?.customer_contact_person || '',
    customer_mobile: initialDraft?.customer_mobile || '',
    customer_email: initialDraft?.customer_email || '',
    customer_address: initialDraft?.customer_address || '',
    customer_gstin: initialDraft?.customer_gstin || '',
    customer_state: initialDraft?.customer_state || 'Gujarat',
    lr_no: initialDraft?.lr_no || '',
    transport_name: initialDraft?.transport_name || '',
    eway_bill_no: initialDraft?.eway_bill_no || '',
    eway_bill_valid_upto: initialDraft?.eway_bill_valid_upto || '',
    pricing_mode: initialDraft?.pricing_mode || 'exclusive',
    tax_mode: initialDraft?.tax_mode || 'none',
    discount_type: initialDraft?.discount_type || 'fixed',
    discount_value: initialDraft?.discount_value ?? 0,
    additional_charges: initialDraft?.additional_charges ?? 0,
    additional_charges_label: initialDraft?.additional_charges_label || 'Additional Charges',
    auto_round_off: initialDraft?.auto_round_off ?? true,
    manual_round_off: initialDraft?.manual_round_off ?? 0,
    bank_details: initialDraft?.bank_details ?? businessProfile.bank_details ?? '',
    terms: initialDraft?.terms || [
      {
        label: '1.Payment :',
        text: businessProfile.default_payment_terms || '50% Advance & 50% After Successful Installation',
      },
      {
        label: '2.Warranty :',
        text: businessProfile.default_warranty_terms || '2 Year from date of installation',
      },
    ],
    notes: initialDraft?.notes || '',
    items: initialDraft?.items || [],
  }));

  // Persist active draft locally in IndexedDB so accidental app closes never lose work
  useEffect(() => {
    idbSet('active_invoice_draft', draft);
  }, [draft]);

  const computed = useMemo(
    () =>
      calculateInvoiceTotals({
        items: draft.items,
        pricingMode: draft.pricing_mode,
        taxMode: draft.tax_mode,
        discountType: draft.discount_type,
        discountValue: draft.discount_value,
        additionalCharges: draft.additional_charges,
        autoRoundOff: draft.auto_round_off,
        manualRoundOff: draft.manual_round_off,
      }),
    [draft]
  );

  const previewInvoice: Invoice = useMemo(
    () => ({
      id: draft.id || 'preview-temp',
      invoice_number: draft.invoice_number,
      invoice_date: draft.invoice_date,
      customer_id: draft.customer_id,
      customer_company_name: draft.customer_company_name,
      customer_contact_person: draft.customer_contact_person,
      customer_mobile: draft.customer_mobile,
      customer_email: draft.customer_email,
      customer_address: draft.customer_address,
      customer_gstin: draft.customer_gstin,
      customer_state: draft.customer_state,
      lr_no: draft.lr_no,
      transport_name: draft.transport_name,
      eway_bill_no: draft.eway_bill_no,
      eway_bill_valid_upto: draft.eway_bill_valid_upto,
      pricing_mode: draft.pricing_mode,
      tax_mode: draft.tax_mode,
      discount_type: draft.discount_type,
      discount_value: draft.discount_value,
      additional_charges: computed.additionalCharges,
      additional_charges_label: draft.additional_charges_label,
      round_off: computed.roundOff,
      auto_round_off: draft.auto_round_off,
      subtotal: computed.subtotal,
      discount_amount: computed.discountAmount,
      taxable_value: computed.taxableValue,
      cgst_amount: computed.cgstAmount,
      sgst_amount: computed.sgstAmount,
      igst_amount: computed.igstAmount,
      gst_total: computed.gstTotal,
      total_amount: computed.totalAmount,
      amount_in_words: computed.amountInWords,
      paid_amount: 0,
      outstanding_amount: computed.totalAmount,
      payment_status: 'Unpaid',
      bank_details: draft.bank_details,
      terms: draft.terms,
      notes: draft.notes,
      items: computed.items,
      payments: [],
    }),
    [draft, computed]
  );

  // Quick Add Customer Modal State
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCust, setNewCust] = useState<Partial<Customer>>({
    company_name: '',
    contact_person: '',
    mobile: '',
    email: '',
    address: '',
    gstin: '',
    state: 'Gujarat',
    notes: '',
  });
  const [custSaving, setCustSaving] = useState(false);

  // Add/Edit Item Sheet State
  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState<{
    product_id?: string | null;
    description: string;
    quantity: string;
    unit: string;
    rate: string;
    gst_rate: string;
    tax_treatment: TaxTreatment;
  }>({
    product_id: null,
    description: '',
    quantity: '1',
    unit: 'PCS',
    rate: '',
    gst_rate: '0',
    tax_treatment: 'non_gst',
  });

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.company_name.toLowerCase().includes(q) ||
        c.contact_person.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q)
    );
  }, [customers, custSearch]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, prodSearch]);

  const selectCustomer = (c: Customer) => {
    setDraft((d) => ({
      ...d,
      customer_id: c.id,
      customer_company_name: c.company_name,
      customer_contact_person: c.contact_person || '',
      customer_mobile: c.mobile || '',
      customer_email: c.email || '',
      customer_address: c.address || '',
      customer_gstin: c.gstin || '',
      customer_state: c.state || 'Gujarat',
    }));
    goToStep(2);
  };

  const handleSaveNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!String(newCust.company_name || '').trim()) return;
    setCustSaving(true);
    try {
      const saved = await onSaveCustomer(newCust);
      setNewCustOpen(false);
      selectCustomer(saved);
    } finally {
      setCustSaving(false);
    }
  };

  const openAddItem = () => {
    setEditingItemId(null);
    setProdSearch('');
    setItemForm({
      product_id: null,
      description: '',
      quantity: '1',
      unit: 'PCS',
      rate: '',
      gst_rate: '0',
      tax_treatment: draft.tax_mode === 'none' ? 'non_gst' : 'taxable',
    });
    setItemSheetOpen(true);
  };

  const openEditItem = (it: InvoiceItem) => {
    setEditingItemId(it.id);
    setProdSearch('');
    setItemForm({
      product_id: it.product_id,
      description: it.description,
      quantity: String(it.quantity),
      unit: it.unit || 'PCS',
      rate: String(it.rate),
      gst_rate: String(it.gst_rate),
      tax_treatment: it.tax_treatment,
    });
    setItemSheetOpen(true);
  };

  const duplicateItem = (it: InvoiceItem) => {
    const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setLastAddedItemId(newId);
    setDraft((d) => ({
      ...d,
      items: [
        ...d.items,
        {
          ...it,
          id: newId,
          sort_order: d.items.length + 1,
        },
      ],
    }));
  };

  const removeItem = (id: string) => {
    if (reducedMotion) {
      setDraft((d) => ({
        ...d,
        items: d.items.filter((it) => it.id !== id),
      }));
      return;
    }
    setRemovingItemIds((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => {
      setDraft((d) => ({
        ...d,
        items: d.items.filter((it) => it.id !== id),
      }));
      setRemovingItemIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 165);
  };

  const pickProductIntoItemForm = (p: Product) => {
    setItemForm({
      product_id: p.id,
      description: p.description || p.name,
      quantity: '1',
      unit: p.unit || 'PCS',
      rate: String(p.default_rate),
      gst_rate: String(p.gst_rate || 0),
      tax_treatment: p.tax_treatment,
    });
  };

  const handleSaveItemForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.description.trim()) return;
    const qty = Math.max(0, Number(itemForm.quantity || 0));
    const rate = Math.max(0, Number(itemForm.rate || 0));
    const gstRate = Math.max(0, Number(itemForm.gst_rate || 0));

    if (editingItemId) {
      setDraft((d) => ({
        ...d,
        items: d.items.map((it) =>
          it.id === editingItemId
            ? {
                ...it,
                product_id: itemForm.product_id,
                description: itemForm.description.trim(),
                quantity: qty,
                unit: itemForm.unit.trim(),
                rate,
                gst_rate: gstRate,
                tax_treatment: itemForm.tax_treatment,
              }
            : it
        ),
      }));
    } else {
      const newId = `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setLastAddedItemId(newId);
      setDraft((d) => ({
        ...d,
        items: [
          ...d.items,
          {
            id: newId,
            sort_order: d.items.length + 1,
            product_id: itemForm.product_id,
            description: itemForm.description.trim(),
            quantity: qty,
            unit: itemForm.unit.trim(),
            rate,
            gst_rate: gstRate,
            tax_treatment: itemForm.tax_treatment,
          },
        ],
      }));
    }
    setItemSheetOpen(false);
  };

  const persistInvoice = async (): Promise<Invoice | null> => {
    setError('');
    if (!draft.customer_company_name.trim()) {
      setError('Please enter a customer/company name.');
      goToStep(2);
      return null;
    }
    if (!draft.invoice_number.trim()) {
      setError('Invoice number is required.');
      goToStep(2);
      return null;
    }
    if (draft.items.length === 0) {
      setError('Please add at least one item.');
      goToStep(3);
      return null;
    }
    setSaving(true);
    try {
      const saved = await onSaveInvoice(previewInvoice);
      setDraft((d) => ({ ...d, id: saved.id }));
      await idbSet('active_invoice_draft', null);
      setSavedNotice('Invoice saved successfully');
      setTimeout(() => setSavedNotice(''), 2500);
      return saved;
    } catch (err) {
      setError((err as Error).message || 'Failed to save invoice');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleShareWhatsApp = async () => {
    const saved = await persistInvoice();
    if (saved) {
      await onShareWhatsApp(saved);
    }
  };

  const handleContinue = () => {
    setError('');
    if (step === 1 && !draft.customer_company_name.trim()) {
      setError('Select an existing customer or tap "+ Add New Customer".');
      return;
    }
    if (step === 2 && (!draft.invoice_number.trim() || !draft.customer_company_name.trim())) {
      setError('Invoice number and customer name are required.');
      return;
    }
    if (step === 3 && draft.items.length === 0) {
      setError('Add at least one item before continuing.');
      return;
    }
    goToStep(step + 1);
  };

  const itemPreviewAmount =
    Math.max(0, Number(itemForm.quantity || 0)) * Math.max(0, Number(itemForm.rate || 0));

  return (
    <div className="pb-wizard-safe flex min-h-[calc(100dvh-5rem)] flex-col">
      {/* Top Wizard Header + Progress */}
      <div className="sticky top-0 z-20 -mx-4 border-b border-slate-200 bg-white/95 px-4 pt-2 pb-3 backdrop-blur-xs">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => (step > 1 ? goToStep(step - 1) : onCancel())}
            className="btn-press flex h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-slate-700 active:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{step > 1 ? 'Back' : 'Cancel'}</span>
          </button>
          <div className="text-center">
            <p className="text-xs font-medium text-slate-500">
              Step {step} of 5 · {STEPS[step - 1].label}
            </p>
            <p className="text-sm font-bold text-slate-900">
              {draft.id ? `Edit #${draft.invoice_number}` : 'New Invoice'}
            </p>
          </div>
          <div className="w-16 text-right text-xs font-bold tabular-nums text-sky-700">
            {formatINR(computed.totalAmount)}
          </div>
        </div>

        {/* 5-step interactive progress bar */}
        <div className="mt-2.5 grid grid-cols-5 gap-1.5">
          {STEPS.map((s) => {
            const active = s.id === step;
            const done = s.id < step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goToStep(s.id)}
                className="flex flex-col items-center gap-1"
              >
                <div
                  className={`h-1.5 w-full rounded-full transition-colors duration-200 ${
                    active ? 'bg-sky-600' : done ? 'bg-sky-300' : 'bg-slate-200'
                  }`}
                />
                <span
                  className={`truncate text-[10px] font-medium transition-colors ${
                    active ? 'text-sky-700' : done ? 'text-slate-700' : 'text-slate-400'
                  }`}
                >
                  {s.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="anim-pop mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="anim-pop mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
          <Check className="h-4 w-4" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Step Content with directional slide transition */}
      <div
        key={step}
        className={`mt-4 flex-1 space-y-4 ${
          stepDir === 'next' ? 'anim-step-next' : 'anim-step-prev'
        }`}
      >
        {/* STEP 1: CUSTOMER SELECTION */}
        {step === 1 && (
          <div className="space-y-3.5">
            <button
              type="button"
              onClick={() => setNewCustOpen(true)}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 text-sm font-semibold text-sky-700 active:bg-sky-100"
            >
              <UserPlus className="h-4 w-4" />
              <span>+ Add New Customer</span>
            </button>

            <div className="relative">
              <Search className="pointer-events-none absolute top-3.5 left-3.5 h-5 w-5 text-slate-400" />
              <input
                type="search"
                value={custSearch}
                onChange={(e) => setCustSearch(e.target.value)}
                placeholder="Search saved customer..."
                className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-11 text-base focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            {draft.customer_company_name && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5">
                <p className="text-xs font-semibold text-sky-700">Selected Customer</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {draft.customer_company_name}
                </p>
                {draft.customer_contact_person && (
                  <p className="text-xs text-slate-600">{draft.customer_contact_person}</p>
                )}
              </div>
            )}

            <div className="space-y-2">
              {filteredCustomers.map((c) => {
                const isSelected = draft.customer_id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCustomer(c)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition active:bg-slate-50 ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50/50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-slate-900">
                        {c.company_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {[c.contact_person, c.mobile].filter(Boolean).join(' · ') || 'Tap to select'}
                      </p>
                    </div>
                    {isSelected && <Check className="h-5 w-5 shrink-0 text-sky-600" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: INVOICE DETAILS */}
        {step === 2 && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Invoice Number *
                </label>
                <input
                  type="text"
                  value={draft.invoice_number}
                  onChange={(e) => setDraft({ ...draft, invoice_number: e.target.value })}
                  className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-semibold focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Invoice Date *
                </label>
                <input
                  type="date"
                  value={draft.invoice_date}
                  onChange={(e) => setDraft({ ...draft, invoice_date: e.target.value })}
                  className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Customer / Company Name *
              </label>
              <input
                type="text"
                value={draft.customer_company_name}
                onChange={(e) => setDraft({ ...draft, customer_company_name: e.target.value })}
                placeholder="e.g. Doon School Maninagar"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Customer Contact Person
              </label>
              <input
                type="text"
                value={draft.customer_contact_person}
                onChange={(e) => setDraft({ ...draft, customer_contact_person: e.target.value })}
                placeholder="e.g. Jeetu Bhai"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Customer Address
              </label>
              <textarea
                rows={2}
                value={draft.customer_address}
                onChange={(e) => setDraft({ ...draft, customer_address: e.target.value })}
                placeholder="Optional address"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>

            {/* Expandable Additional Invoice Details */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowOptionalDetails((v) => !v)}
                className="flex min-h-[50px] w-full items-center justify-between px-4 text-sm font-semibold text-slate-800"
              >
                <span>Additional Invoice Details (LR, Transport, E-way)</span>
                {showOptionalDetails ? (
                  <ChevronUp className="h-5 w-5 text-slate-500" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-slate-500" />
                )}
              </button>

              {showOptionalDetails && (
                <div className="space-y-3 border-t border-slate-200 bg-white p-4 rounded-b-2xl">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">LR / NO</label>
                      <input
                        type="text"
                        value={draft.lr_no}
                        onChange={(e) => setDraft({ ...draft, lr_no: e.target.value })}
                        className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Transport Name
                      </label>
                      <input
                        type="text"
                        value={draft.transport_name}
                        onChange={(e) => setDraft({ ...draft, transport_name: e.target.value })}
                        className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        E-way Bill No
                      </label>
                      <input
                        type="text"
                        value={draft.eway_bill_no}
                        onChange={(e) => setDraft({ ...draft, eway_bill_no: e.target.value })}
                        className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Valid Up to
                      </label>
                      <input
                        type="date"
                        value={draft.eway_bill_valid_upto}
                        onChange={(e) =>
                          setDraft({ ...draft, eway_bill_valid_upto: e.target.value })
                        }
                        className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Customer Mobile
                      </label>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={draft.customer_mobile}
                        onChange={(e) => setDraft({ ...draft, customer_mobile: e.target.value })}
                        className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Customer GSTIN
                      </label>
                      <input
                        type="text"
                        value={draft.customer_gstin}
                        onChange={(e) =>
                          setDraft({ ...draft, customer_gstin: e.target.value.toUpperCase() })
                        }
                        className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base uppercase focus:border-sky-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: ITEMS (Mobile Item Cards, NO desktop table) */}
        {step === 3 && (
          <div className="space-y-3.5">
            <button
              type="button"
              onClick={openAddItem}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-sky-300 bg-sky-50 text-sm font-semibold text-sky-700 active:bg-sky-100"
            >
              <Plus className="h-5 w-5" />
              <span>+ Add Item</span>
            </button>

            {computed.items.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                No items added yet. Tap "+ Add Item" to pick a product or enter a custom item.
              </div>
            ) : (
            <div className="space-y-2.5">
                {computed.items.map((it, idx) => {
                  const isRemoving = Boolean(removingItemIds[it.id]);
                  const isJustAdded = lastAddedItemId === it.id;
                  return (
                  <div
                    key={it.id}
                    className={`rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs ${
                      isRemoving ? 'item-removing' : isJustAdded ? 'anim-card-in' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-sky-700">Item #{idx + 1}</p>
                        <p className="mt-0.5 whitespace-pre-wrap text-base font-semibold text-slate-900">
                          {it.description}
                        </p>
                      </div>
                      <p className="shrink-0 text-base font-bold text-slate-900">
                        {formatINR(it.line_total)}
                      </p>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span>
                        Qty: <strong>{it.quantity}</strong> {it.unit}
                      </span>
                      <span>
                        Rate: <strong>{formatINR(it.rate)}</strong>
                      </span>
                      <span>
                        Tax:{' '}
                        <strong>
                          {draft.tax_mode === 'none' || it.tax_treatment !== 'taxable'
                            ? it.tax_treatment === 'exempt'
                              ? 'Exempt'
                              : 'Non-GST'
                            : `GST ${it.gst_rate}% (${formatINR(it.gst_amount)})`}
                        </strong>
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => openEditItem(it)}
                        className="btn-press flex h-10 items-center justify-center gap-1 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 active:bg-slate-200"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateItem(it)}
                        className="btn-press flex h-10 items-center justify-center gap-1 rounded-xl bg-slate-100 text-xs font-semibold text-slate-700 active:bg-slate-200"
                      >
                        <Copy className="h-3.5 w-3.5" /> Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(it.id)}
                        className="btn-press flex h-10 items-center justify-center gap-1 rounded-xl bg-rose-50 text-xs font-semibold text-rose-700 active:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STEP 4: TAX & TOTAL */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900">Tax Configuration</h2>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600">
                  GST Application
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'none', label: 'No GST' },
                    { id: 'cgst_sgst', label: 'CGST + SGST' },
                    { id: 'igst', label: 'IGST' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraft({ ...draft, tax_mode: opt.id as TaxMode })}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                        draft.tax_mode === opt.id
                          ? 'border-sky-600 bg-sky-50 text-sky-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {draft.tax_mode !== 'none' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">
                    Item Rate Pricing
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'exclusive', label: 'GST Exclusive' },
                      { id: 'inclusive', label: 'GST Inclusive' },
                    ].map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setDraft({ ...draft, pricing_mode: pm.id as PricingMode })}
                        className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                          draft.pricing_mode === pm.id
                            ? 'border-sky-600 bg-sky-50 text-sky-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Discount & Charges */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900">Discount & Charges</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Discount Type
                  </label>
                  <select
                    value={draft.discount_type}
                    onChange={(e) =>
                      setDraft({ ...draft, discount_type: e.target.value as DiscountType })
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-sky-600 focus:outline-none"
                  >
                    <option value="fixed">Fixed (₹)</option>
                    <option value="percent">Percentage (%)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Discount Value
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={draft.discount_value}
                    onChange={(e) =>
                      setDraft({ ...draft, discount_value: Number(e.target.value || 0) })
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Charge Label
                  </label>
                  <input
                    type="text"
                    value={draft.additional_charges_label}
                    onChange={(e) =>
                      setDraft({ ...draft, additional_charges_label: e.target.value })
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Additional Charges (₹)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={draft.additional_charges}
                    onChange={(e) =>
                      setDraft({ ...draft, additional_charges: Number(e.target.value || 0) })
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-sm font-medium text-slate-700">Auto Round-Off Total</span>
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, auto_round_off: !draft.auto_round_off })}
                  className={`h-8 w-14 rounded-full p-1 transition ${
                    draft.auto_round_off ? 'bg-sky-600' : 'bg-slate-300'
                  }`}
                >
                  <div
                    className={`h-6 w-6 rounded-full bg-white transition ${
                      draft.auto_round_off ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              {!draft.auto_round_off && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Manual Round-Off (₹)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={draft.manual_round_off}
                    onChange={(e) =>
                      setDraft({ ...draft, manual_round_off: Number(e.target.value || 0) })
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Summary Breakdown Card */}
            <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatINR(computed.subtotal, true)}</span>
              </div>
              {computed.discountAmount > 0 && (
                <div className="flex justify-between text-rose-700">
                  <span>Discount</span>
                  <span>-{formatINR(computed.discountAmount, true)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Taxable Value</span>
                <span>{formatINR(computed.taxableValue, true)}</span>
              </div>
              {computed.cgstAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>CGST</span>
                  <span>{formatINR(computed.cgstAmount, true)}</span>
                </div>
              )}
              {computed.sgstAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>SGST</span>
                  <span>{formatINR(computed.sgstAmount, true)}</span>
                </div>
              )}
              {computed.igstAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>IGST</span>
                  <span>{formatINR(computed.igstAmount, true)}</span>
                </div>
              )}
              {computed.additionalCharges > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{draft.additional_charges_label}</span>
                  <span>+{formatINR(computed.additionalCharges, true)}</span>
                </div>
              )}
              {computed.roundOff !== 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Round-Off</span>
                  <span>
                    {computed.roundOff > 0 ? '+' : ''}
                    {computed.roundOff.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-sky-200 pt-2 text-base font-bold text-slate-900">
                <span>Final Total</span>
                <span>{formatINR(computed.totalAmount)}</span>
              </div>
              <p className="text-xs font-medium text-slate-600">{computed.amountInWords}</p>
            </div>

            {/* Bank & Terms */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Bank Details on Invoice
                </label>
                <input
                  type="text"
                  value={draft.bank_details}
                  onChange={(e) => setDraft({ ...draft, bank_details: e.target.value })}
                  placeholder="Account Name, A/C No, IFSC"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Payment Term
                </label>
                <input
                  type="text"
                  value={draft.terms[0]?.text || ''}
                  onChange={(e) => {
                    const next = [...draft.terms];
                    next[0] = { label: '1.Payment :', text: e.target.value };
                    setDraft({ ...draft, terms: next });
                  }}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Warranty Term
                </label>
                <input
                  type="text"
                  value={draft.terms[1]?.text || ''}
                  onChange={(e) => {
                    const next = [...draft.terms];
                    next[1] = { label: '2.Warranty :', text: e.target.value };
                    setDraft({ ...draft, terms: next });
                  }}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: PREVIEW & SHARE */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => goToStep(3)}
                className="btn-press flex min-h-[42px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 active:bg-slate-200"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Edit
              </button>
              <button
                type="button"
                onClick={persistInvoice}
                disabled={saving}
                className="btn-press flex min-h-[42px] items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white active:bg-sky-700 disabled:opacity-60"
              >
                <Check className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Invoice'}
              </button>
            </div>

            <InvoicePaperPreview
              invoice={previewInvoice}
              businessProfile={businessProfile}
              config={templateConfig}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const saved = await persistInvoice();
                  if (saved) await onDownloadWord(saved);
                }}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 active:bg-slate-100"
              >
                <FileText className="h-4 w-4 text-sky-600" /> Download Word
              </button>
              <button
                type="button"
                onClick={async () => {
                  const saved = await persistInvoice();
                  if (saved) await onDownloadPdf(saved);
                }}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 active:bg-slate-100"
              >
                <FileDown className="h-4 w-4 text-sky-600" /> Download PDF
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Summary + Action Bar (hides cleanly when mobile keyboard is open so inputs stay unobstructed) */}
      {!keyboardOpen && (
      <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 px-4 pt-2.5 pb-3 shadow-lg backdrop-blur-xs safe-bottom md:left-60">
        {step === 3 && (
          <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white">
            <span>Subtotal {formatINR(computed.subtotal)}</span>
            <span>GST {formatINR(computed.gstTotal)}</span>
            <span className="font-bold text-sky-300">Total {formatINR(computed.totalAmount)}</span>
          </div>
        )}

        {step < 5 ? (
          <button
            type="button"
            onClick={handleContinue}
            className="btn-press flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 text-base font-semibold text-white active:bg-sky-700"
          >
            Continue
          </button>
        ) : (
          <div className="grid grid-cols-5 gap-2">
            <button
              type="button"
              onClick={persistInvoice}
              disabled={saving}
              className="btn-press col-span-2 flex h-12 items-center justify-center rounded-xl border border-sky-600 bg-white text-sm font-semibold text-sky-700 active:bg-sky-50 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Invoice'}
            </button>
            <button
              type="button"
              onClick={handleShareWhatsApp}
              disabled={saving}
              className="btn-press col-span-3 flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-semibold text-white active:bg-emerald-700 disabled:opacity-60"
            >
              <Share2 className="h-4 w-4" />
              <span>Share PDF on WhatsApp</span>
            </button>
          </div>
        )}
      </div>
      )}

      {/* Add Item Bottom Sheet */}
      <BottomSheet
        open={itemSheetOpen}
        onClose={() => setItemSheetOpen(false)}
        title={editingItemId ? 'Edit Invoice Item' : 'Add Invoice Item'}
        fullScreen
        footer={
          <button
            type="submit"
            form="invoice-item-form"
            className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700"
          >
            {editingItemId ? 'Update Item' : 'Add to Invoice'}
          </button>
        }
      >
        <div className="space-y-4">
          {/* Saved Products Quick Picker */}
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Select Saved Product / Service
            </p>
            <input
              type="search"
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder="Filter saved products..."
              className="mb-2 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base focus:border-sky-600 focus:bg-white focus:outline-none"
            />
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickProductIntoItemForm(p)}
                  className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left active:bg-sky-50"
                >
                  <p className="text-xs font-semibold text-slate-900">{p.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {formatINR(p.default_rate)} / {p.unit}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <form id="invoice-item-form" onSubmit={handleSaveItemForm} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Item Description *
              </label>
              <textarea
                rows={2}
                required
                value={itemForm.description}
                onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                placeholder="e.g. Rack for wheel"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Quantity</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  min="0"
                  value={itemForm.quantity}
                  onChange={(e) => setItemForm({ ...itemForm, quantity: e.target.value })}
                  className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Rate (₹)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  required
                  value={itemForm.rate}
                  onChange={(e) => setItemForm({ ...itemForm, rate: e.target.value })}
                  placeholder="0.00"
                  className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Unit (MOU)</label>
              <input
                type="text"
                value={itemForm.unit}
                onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                placeholder="PCS, M, JOB..."
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
              <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto">
                {QUICK_UNITS.map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setItemForm({ ...itemForm, unit: u })}
                    className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 text-xs font-medium ${
                      itemForm.unit === u
                        ? 'border-sky-600 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Tax Treatment
                </label>
                <select
                  value={itemForm.tax_treatment}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, tax_treatment: e.target.value as TaxTreatment })
                  }
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-sky-600 focus:outline-none"
                >
                  <option value="non_gst">Non-GST</option>
                  <option value="taxable">GST Taxable</option>
                  <option value="exempt">Exempt</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">GST %</label>
                <select
                  value={itemForm.gst_rate}
                  disabled={itemForm.tax_treatment !== 'taxable'}
                  onChange={(e) => setItemForm({ ...itemForm, gst_rate: e.target.value })}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base disabled:bg-slate-100 focus:border-sky-600 focus:outline-none"
                >
                  <option value="0">0%</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-900">
              <span>Calculated Amount</span>
              <span>{formatINR(itemPreviewAmount, true)}</span>
            </div>
          </form>
        </div>
      </BottomSheet>

      {/* Quick Add New Customer Sheet */}
      <BottomSheet
        open={newCustOpen}
        onClose={() => setNewCustOpen(false)}
        title="Add New Customer"
        fullScreen
        footer={
          <button
            type="submit"
            form="quick-cust-form"
            disabled={custSaving}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700"
          >
            {custSaving ? 'Saving...' : 'Save & Select Customer'}
          </button>
        }
      >
        <form id="quick-cust-form" onSubmit={handleSaveNewCustomer} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Company Name *</label>
            <input
              type="text"
              required
              value={newCust.company_name || ''}
              onChange={(e) => setNewCust({ ...newCust, company_name: e.target.value })}
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Contact Person</label>
            <input
              type="text"
              value={newCust.contact_person || ''}
              onChange={(e) => setNewCust({ ...newCust, contact_person: e.target.value })}
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Mobile</label>
              <input
                type="tel"
                inputMode="tel"
                value={newCust.mobile || ''}
                onChange={(e) => setNewCust({ ...newCust, mobile: e.target.value })}
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                inputMode="email"
                value={newCust.email || ''}
                onChange={(e) => setNewCust({ ...newCust, email: e.target.value })}
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Address</label>
            <textarea
              rows={2}
              value={newCust.address || ''}
              onChange={(e) => setNewCust({ ...newCust, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">GSTIN</label>
              <input
                type="text"
                value={newCust.gstin || ''}
                onChange={(e) => setNewCust({ ...newCust, gstin: e.target.value.toUpperCase() })}
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base uppercase focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">State</label>
              <input
                type="text"
                value={newCust.state || ''}
                onChange={(e) => setNewCust({ ...newCust, state: e.target.value })}
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Notes</label>
            <input
              type="text"
              value={newCust.notes || ''}
              onChange={(e) => setNewCust({ ...newCust, notes: e.target.value })}
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
