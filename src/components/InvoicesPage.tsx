import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Eye,
  Pencil,
  Copy,
  FileDown,
  FileText,
  Share2,
  Wallet,
  Trash2,
  MoreVertical,
  Plus,
} from 'lucide-react';
import type { BusinessProfile, Invoice, TemplateConfig } from '../types';
import { formatDisplayDate, formatINR } from '../utils/calculations';
import { BottomSheet } from './BottomSheet';
import { InvoicePaperPreview } from './InvoicePaperPreview';

interface InvoicesPageProps {
  invoices: Invoice[];
  businessProfile: BusinessProfile;
  templateConfig: TemplateConfig;
  initialFilter?: string;
  selectedInvoice: Invoice | null;
  onSelectInvoice: (inv: Invoice | null) => void;
  onEditInvoice: (inv: Invoice) => void;
  onDuplicateInvoice: (inv: Invoice) => void;
  onDeleteInvoice: (id: string) => Promise<void>;
  onDownloadWord: (inv: Invoice) => Promise<void>;
  onDownloadPdf: (inv: Invoice) => Promise<void>;
  onShareWhatsApp: (inv: Invoice) => Promise<void>;
  onAddPayment: (
    invoiceId: string,
    pay: {
      amount: number;
      payment_date: string;
      payment_method: string;
      transaction_ref: string;
      notes: string;
    }
  ) => Promise<void>;
  onDeletePayment: (paymentId: string) => Promise<void>;
  paymentModalInvoice: Invoice | null;
  onSetPaymentModalInvoice: (inv: Invoice | null) => void;
  onCreateNew: () => void;
}

const FILTERS = ['All', 'Unpaid', 'Partially Paid', 'Paid'] as const;

export const InvoicesPage: React.FC<InvoicesPageProps> = ({
  invoices,
  businessProfile,
  templateConfig,
  initialFilter = 'All',
  selectedInvoice,
  onSelectInvoice,
  onEditInvoice,
  onDuplicateInvoice,
  onDeleteInvoice,
  onDownloadWord,
  onDownloadPdf,
  onShareWhatsApp,
  onAddPayment,
  onDeletePayment,
  paymentModalInvoice,
  onSetPaymentModalInvoice,
  onCreateNew,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialFilter);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [moreActionsInvoice, setMoreActionsInvoice] = useState<Invoice | null>(null);
  const [visibleCount, setVisibleCount] = useState(30);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState('UPI');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paySaving, setPaySaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'All' && inv.payment_status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoice_number.toLowerCase().includes(q) ||
        inv.customer_company_name.toLowerCase().includes(q) ||
        inv.customer_contact_person.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter]);

  useEffect(() => {
    setVisibleCount(30);
  }, [search, statusFilter]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= filtered.length || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(filtered.length, c + 30));
        }
      },
      { rootMargin: '250px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, filtered.length]);

  const visibleInvoices = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  const openPaymentSheet = (inv: Invoice) => {
    setPayAmount(String(inv.outstanding_amount || inv.total_amount || ''));
    setPayDate(new Date().toISOString().slice(0, 10));
    setPayMethod('UPI');
    setPayRef('');
    setPayNotes('');
    onSetPaymentModalInvoice(inv);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    const amt = Number(payAmount);
    if (!(amt > 0)) return;
    setPaySaving(true);
    try {
      await onAddPayment(paymentModalInvoice.id, {
        amount: amt,
        payment_date: payDate,
        payment_method: payMethod,
        transaction_ref: payRef,
        notes: payNotes,
      });
      onSetPaymentModalInvoice(null);
    } finally {
      setPaySaving(false);
    }
  };

  const activeDetail = useMemo(() => {
    if (!selectedInvoice) return null;
    return invoices.find((i) => i.id === selectedInvoice.id) || selectedInvoice;
  }, [selectedInvoice, invoices]);

  return (
    <div className="space-y-4 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Invoices</h1>
          <p className="text-xs text-slate-500">{invoices.length} saved bills</p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="flex min-h-[46px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 text-sm font-semibold text-white active:bg-sky-700"
        >
          <Plus className="h-4 w-4" />
          <span>New</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-3.5 left-3.5 h-5 w-5 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search invoice # or customer..."
          className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-11 text-base focus:border-sky-600 focus:bg-white focus:outline-none"
        />
      </div>

      {/* Filter Chips */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setStatusFilter(f)}
            className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition ${
              statusFilter === f
                ? 'bg-sky-600 text-white'
                : 'border border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Invoice Cards (No wide tables) */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="anim-pop rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No invoices match your filter.
          </div>
        ) : (
          visibleInvoices.map((inv) => (
            <div
              key={inv.id}
              className="list-card-opt rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectInvoice(inv)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-sky-700">#{inv.invoice_number}</span>
                    <span className="text-xs text-slate-400">
                      {formatDisplayDate(inv.invoice_date)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-base font-semibold text-slate-900">
                    {inv.customer_company_name}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setMoreActionsInvoice(inv)}
                  aria-label="Invoice actions"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 active:bg-slate-100"
                >
                  <MoreVertical className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5">
                <div>
                  <p className="text-base font-bold text-slate-900">{formatINR(inv.total_amount)}</p>
                  {inv.outstanding_amount > 0 && inv.paid_amount > 0 && (
                    <p className="text-[11px] text-amber-700">
                      Due: {formatINR(inv.outstanding_amount)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      inv.payment_status === 'Paid'
                        ? 'bg-emerald-100 text-emerald-700'
                        : inv.payment_status === 'Partially Paid'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {inv.payment_status}
                  </span>
                  <button
                    type="button"
                    onClick={() => onShareWhatsApp(inv)}
                    aria-label="Share on WhatsApp"
                    className="btn-press flex h-11 items-center gap-1 rounded-xl bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 active:bg-emerald-100"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>WhatsApp</span>
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
        {visibleCount < filtered.length && (
          <div ref={sentinelRef} className="py-3 text-center text-xs text-slate-400">
            Loading more invoices...
          </div>
        )}
      </div>

      {/* Invoice Details Sheet */}
      <BottomSheet
        open={Boolean(activeDetail)}
        onClose={() => onSelectInvoice(null)}
        title={`Invoice #${activeDetail?.invoice_number || ''}`}
        subtitle={activeDetail?.customer_company_name}
        fullScreen
        footer={
          activeDetail && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onDownloadPdf(activeDetail)}
                className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800 active:bg-slate-200"
              >
                <FileDown className="h-4 w-4" /> PDF
              </button>
              <button
                type="button"
                onClick={() => onShareWhatsApp(activeDetail)}
                className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-semibold text-white active:bg-emerald-700"
              >
                <Share2 className="h-4 w-4" /> WhatsApp PDF
              </button>
            </div>
          )
        }
      >
        {activeDetail && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Total Bill</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    activeDetail.payment_status === 'Paid'
                      ? 'bg-emerald-100 text-emerald-700'
                      : activeDetail.payment_status === 'Partially Paid'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {activeDetail.payment_status}
                </span>
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {formatINR(activeDetail.total_amount)}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600">
                <div>Paid: {formatINR(activeDetail.paid_amount)}</div>
                <div className="text-right font-semibold text-amber-700">
                  Outstanding: {formatINR(activeDetail.outstanding_amount)}
                </div>
              </div>
            </div>

            {/* Primary Actions Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewInvoice(activeDetail)}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 text-sm font-semibold text-sky-700 active:bg-sky-100"
              >
                <Eye className="h-4 w-4" /> View A4
              </button>
              <button
                type="button"
                onClick={() => onDownloadWord(activeDetail)}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 active:bg-slate-100"
              >
                <FileText className="h-4 w-4" /> Word (.docx)
              </button>
              <button
                type="button"
                onClick={() => {
                  const inv = activeDetail;
                  onSelectInvoice(null);
                  onEditInvoice(inv);
                }}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 active:bg-slate-100"
              >
                <Pencil className="h-4 w-4" /> Edit
              </button>
              <button
                type="button"
                onClick={() => {
                  const inv = activeDetail;
                  onSelectInvoice(null);
                  onDuplicateInvoice(inv);
                }}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 active:bg-slate-100"
              >
                <Copy className="h-4 w-4" /> Duplicate
              </button>
            </div>

            {/* Payments History */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Payments</h3>
                <button
                  type="button"
                  onClick={() => openPaymentSheet(activeDetail)}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-semibold text-white active:bg-sky-700"
                >
                  <Wallet className="h-3.5 w-3.5" /> Record Payment
                </button>
              </div>
              {(!activeDetail.payments || activeDetail.payments.length === 0) ? (
                <p className="mt-2 text-xs text-slate-500">No payments recorded yet.</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {activeDetail.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {formatINR(p.amount)} · {p.payment_method}
                        </p>
                        <p className="text-slate-500">
                          {formatDisplayDate(p.payment_date)}
                          {p.transaction_ref ? ` · Ref: ${p.transaction_ref}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeletePayment(p.id)}
                        aria-label="Remove payment"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 active:bg-rose-100"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Items Summary */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-bold text-slate-900">
                Items ({activeDetail.items?.length || 0})
              </h3>
              <div className="mt-2.5 space-y-2">
                {(activeDetail.items || []).map((it, idx) => (
                  <div
                    key={it.id}
                    className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 text-xs last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {idx + 1}. {it.description}
                      </p>
                      <p className="text-slate-500">
                        Qty: {it.quantity} {it.unit} × {formatINR(it.rate)}
                      </p>
                    </div>
                    <p className="font-semibold text-slate-900">{formatINR(it.line_total)}</p>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (!window.confirm(`Delete invoice #${activeDetail.invoice_number}?`)) return;
                await onDeleteInvoice(activeDetail.id);
                onSelectInvoice(null);
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700 active:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" /> Delete Invoice
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Bottom Action Sheet for card overflow menu */}
      <BottomSheet
        open={Boolean(moreActionsInvoice)}
        onClose={() => setMoreActionsInvoice(null)}
        title={`#${moreActionsInvoice?.invoice_number || ''} Actions`}
        subtitle={moreActionsInvoice?.customer_company_name}
      >
        {moreActionsInvoice && (
          <div className="space-y-2">
            {[
              {
                label: 'View Invoice Details',
                icon: Eye,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  onSelectInvoice(inv);
                },
              },
              {
                label: 'Preview A4 Layout',
                icon: Eye,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  setPreviewInvoice(inv);
                },
              },
              {
                label: 'Edit Invoice',
                icon: Pencil,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  onEditInvoice(inv);
                },
              },
              {
                label: 'Duplicate Invoice',
                icon: Copy,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  onDuplicateInvoice(inv);
                },
              },
              {
                label: 'Record Payment',
                icon: Wallet,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  openPaymentSheet(inv);
                },
              },
              {
                label: 'Download Word (.docx)',
                icon: FileText,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  onDownloadWord(inv);
                },
              },
              {
                label: 'Download PDF',
                icon: FileDown,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  onDownloadPdf(inv);
                },
              },
              {
                label: 'Share PDF on WhatsApp',
                icon: Share2,
                onClick: () => {
                  const inv = moreActionsInvoice;
                  setMoreActionsInvoice(null);
                  onShareWhatsApp(inv);
                },
              },
            ].map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.label}
                  type="button"
                  onClick={act.onClick}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-xl bg-slate-50 px-4 text-sm font-medium text-slate-800 active:bg-slate-200"
                >
                  <Icon className="h-4 w-4 text-slate-500" />
                  <span>{act.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={async () => {
                const inv = moreActionsInvoice;
                if (!window.confirm(`Delete invoice #${inv.invoice_number}?`)) return;
                setMoreActionsInvoice(null);
                await onDeleteInvoice(inv.id);
              }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl bg-rose-50 px-4 text-sm font-semibold text-rose-700 active:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete Invoice</span>
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Record Payment Bottom Sheet */}
      <BottomSheet
        open={Boolean(paymentModalInvoice)}
        onClose={() => onSetPaymentModalInvoice(null)}
        title="Record Payment"
        subtitle={
          paymentModalInvoice
            ? `#${paymentModalInvoice.invoice_number} · Outstanding ${formatINR(
                paymentModalInvoice.outstanding_amount
              )}`
            : undefined
        }
        footer={
          <button
            type="submit"
            form="payment-form"
            disabled={paySaving}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
          >
            {paySaving ? 'Recording...' : 'Save Payment'}
          </button>
        }
      >
        <form id="payment-form" onSubmit={handleSavePayment} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Amount Received (₹) *</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base font-semibold focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Payment Date</label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-sky-600 focus:outline-none"
              >
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Card">Card</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Transaction Reference</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="UTR / Cheque No."
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Notes</label>
            <input
              type="text"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="Optional note"
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
        </form>
      </BottomSheet>

      {/* Full-Screen A4 Preview Sheet */}
      <BottomSheet
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={`Invoice #${previewInvoice?.invoice_number || ''} Preview`}
        fullScreen
        footer={
          previewInvoice && (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onDownloadWord(previewInvoice)}
                className="flex h-12 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 active:bg-slate-200"
              >
                <FileText className="h-4 w-4" /> Word
              </button>
              <button
                type="button"
                onClick={() => onDownloadPdf(previewInvoice)}
                className="flex h-12 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 active:bg-slate-200"
              >
                <FileDown className="h-4 w-4" /> PDF
              </button>
              <button
                type="button"
                onClick={() => onShareWhatsApp(previewInvoice)}
                className="flex h-12 items-center justify-center gap-1 rounded-xl bg-emerald-600 text-xs font-semibold text-white active:bg-emerald-700"
              >
                <Share2 className="h-4 w-4" /> WhatsApp
              </button>
            </div>
          )
        }
      >
        {previewInvoice && (
          <InvoicePaperPreview
            invoice={previewInvoice}
            businessProfile={businessProfile}
            config={templateConfig}
          />
        )}
      </BottomSheet>
    </div>
  );
};
