import React, { useMemo } from 'react';
import {
  Plus,
  Settings,
  ArrowUpRight,
  Clock,
  IndianRupee,
  CheckCircle2,
  FileText,
  ChevronRight,
} from 'lucide-react';
import type { BusinessProfile, Invoice } from '../types';
import { formatDisplayDate, formatINR } from '../utils/calculations';
import { ScrollReveal, useCountUp } from '../utils/uiHooks';

interface HomeDashboardProps {
  businessProfile: BusinessProfile;
  invoices: Invoice[];
  onCreateInvoice: () => void;
  onOpenSettings: () => void;
  onSelectInvoice: (invoice: Invoice) => void;
  onViewAllInvoices: (filter?: string) => void;
  onRecordPayment: (invoice: Invoice) => void;
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  businessProfile,
  invoices,
  onCreateInvoice,
  onOpenSettings,
  onSelectInvoice,
  onViewAllInvoices,
  onRecordPayment,
}) => {
  const { totalBilled, amountReceived, outstandingAmount, unpaidList, recentInvoices } = useMemo(() => {
    let billed = 0;
    let received = 0;
    let outstanding = 0;
    const unpaid: Invoice[] = [];
    for (const inv of invoices) {
      billed += Number(inv.total_amount || 0);
      received += Number(inv.paid_amount || 0);
      outstanding += Number(inv.outstanding_amount || 0);
      if (inv.payment_status !== 'Paid') unpaid.push(inv);
    }
    return {
      totalBilled: billed,
      amountReceived: received,
      outstandingAmount: outstanding,
      unpaidList: unpaid,
      recentInvoices: invoices.slice(0, 4),
    };
  }, [invoices]);

  const animatedBilled = useCountUp(totalBilled);
  const animatedReceived = useCountUp(amountReceived);
  const animatedOutstanding = useCountUp(outstandingAmount);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date()),
    []
  );

  return (
    <div className="space-y-5 pb-4">
      {/* Top Header */}
      <div className="anim-card-in flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">
            {getGreeting()}, {businessProfile.signature_name || 'Mitesh'} · {todayFormatted}
          </p>
          <h1 className="truncate text-xl font-bold text-slate-900">
            {businessProfile.business_name || 'Live Security System'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Business Settings"
          className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
        >
          <Settings className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Focus 1: Create Invoice */}
      <button
        type="button"
        onClick={onCreateInvoice}
        className="btn-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-5 py-3.5 text-base font-semibold text-white shadow-xs hover:bg-sky-700 active:bg-sky-700"
      >
        <Plus className="h-5 w-5 stroke-[2.5]" />
        <span>+ Create New Invoice</span>
      </button>

      {/* Compact 2-Column Summary Cards with subtle stagger */}
      <div className="grid grid-cols-2 gap-3">
        <div
          className="anim-card-in rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5"
          style={{ animationDelay: '30ms' }}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Billed</span>
            <FileText className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-1.5 truncate text-lg font-bold tabular-nums text-slate-900">
            {formatINR(Math.round(animatedBilled))}
          </p>
        </div>

        <div
          className="anim-card-in rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5"
          style={{ animationDelay: '65ms' }}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Received</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 truncate text-lg font-bold tabular-nums text-emerald-700">
            {formatINR(Math.round(animatedReceived))}
          </p>
        </div>

        <div
          className="anim-card-in rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5"
          style={{ animationDelay: '100ms' }}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Outstanding</span>
            <IndianRupee className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 truncate text-lg font-bold tabular-nums text-amber-700">
            {formatINR(Math.round(animatedOutstanding))}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onViewAllInvoices('Unpaid')}
          className="btn-press anim-card-in rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 text-left active:bg-slate-100"
          style={{ animationDelay: '135ms' }}
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Unpaid Bills</span>
            <Clock className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <p className="text-lg font-bold tabular-nums text-slate-900">{unpaidList.length}</p>
            <ArrowUpRight className="h-4 w-4 text-slate-400" />
          </div>
        </button>
      </div>

      {/* Primary Focus 2: Outstanding Payments */}
      <ScrollReveal>
        <section aria-label="Outstanding Payments" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Outstanding Payments</h2>
            {unpaidList.length > 0 && (
              <button
                type="button"
                onClick={() => onViewAllInvoices('Unpaid')}
                className="btn-press flex min-h-[40px] items-center gap-0.5 px-1 text-xs font-semibold text-sky-600"
              >
                See all <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {unpaidList.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-500">
              All invoices are fully paid.
            </div>
          ) : (
            <div className="space-y-2.5">
              {unpaidList.slice(0, 3).map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => onSelectInvoice(inv)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {inv.customer_company_name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          inv.payment_status === 'Partially Paid'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {inv.payment_status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      #{inv.invoice_number} · Due {formatINR(inv.outstanding_amount)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRecordPayment(inv)}
                    className="btn-press min-h-[44px] shrink-0 rounded-xl border border-sky-200 bg-sky-50 px-3 text-xs font-semibold text-sky-700 active:bg-sky-100"
                  >
                    Record Pay
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>

      {/* Primary Focus 3: Recent Invoices */}
      <ScrollReveal delayMs={40}>
        <section aria-label="Recent Invoices" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Invoices</h2>
            <button
              type="button"
              onClick={() => onViewAllInvoices('All')}
              className="btn-press flex min-h-[40px] items-center gap-0.5 px-1 text-xs font-semibold text-sky-600"
            >
              View all <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
              No invoices yet. Tap "+ Create New Invoice" to start.
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentInvoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onSelectInvoice(inv)}
                  className="btn-press flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-2xs active:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-sky-700">#{inv.invoice_number}</span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {inv.customer_company_name}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatDisplayDate(inv.invoice_date)} · {inv.items?.length || 0} item(s)
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-slate-900">{formatINR(inv.total_amount)}</p>
                    <span
                      className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                        inv.payment_status === 'Paid'
                          ? 'bg-emerald-100 text-emerald-700'
                          : inv.payment_status === 'Partially Paid'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {inv.payment_status}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>
    </div>
  );
};
