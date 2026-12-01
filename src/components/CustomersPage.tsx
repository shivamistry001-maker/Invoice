import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Phone,
  Mail,
  MapPin,
  Pencil,
  Trash2,
  Building2,
  User,
} from 'lucide-react';
import type { Customer } from '../types';
import { BottomSheet } from './BottomSheet';

interface CustomersPageProps {
  customers: Customer[];
  onSaveCustomer: (customer: Partial<Customer>) => Promise<Customer>;
  onDeleteCustomer: (id: string) => Promise<void>;
  onCreateInvoiceForCustomer?: (customer: Customer) => void;
}

const EMPTY_FORM: Partial<Customer> = {
  company_name: '',
  contact_person: '',
  mobile: '',
  email: '',
  address: '',
  gstin: '',
  state: 'Gujarat',
  notes: '',
};

export const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  onSaveCustomer,
  onDeleteCustomer,
  onCreateInvoiceForCustomer,
}) => {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState<Partial<Customer>>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [visibleCount, setVisibleCount] = useState(40);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.company_name.toLowerCase().includes(q) ||
        c.contact_person.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q)
    );
  }, [customers, search]);

  useEffect(() => {
    setVisibleCount(40);
  }, [search]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= filtered.length || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(filtered.length, c + 40));
        }
      },
      { rootMargin: '250px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visibleCount, filtered.length]);

  const visibleCustomers = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  const openNew = () => {
    setForm(EMPTY_FORM);
    setError('');
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setDetailCustomer(null);
    setForm(c);
    setError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!String(form.company_name || '').trim()) {
      setError('Company name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSaveCustomer(form);
      setFormOpen(false);
    } catch (err) {
      setError((err as Error).message || 'Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    if (!window.confirm(`Delete customer "${c.company_name}"?`)) return;
    await onDeleteCustomer(c.id);
    setDetailCustomer(null);
  };

  return (
    <div className="space-y-4 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Customers</h1>
          <p className="text-xs text-slate-500">{customers.length} saved parties</p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="flex min-h-[46px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 text-sm font-semibold text-white active:bg-sky-700"
        >
          <Plus className="h-4 w-4" />
          <span>+ Add New Customer</span>
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-3.5 left-3.5 h-5 w-5 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search company, person, mobile, GSTIN..."
          className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-11 text-base text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none"
        />
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="anim-pop rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No matching customers found.
          </div>
        ) : (
          visibleCustomers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setDetailCustomer(c)}
              className="btn-press list-card-opt w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs active:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-slate-900">{c.company_name}</p>
                  {c.contact_person && (
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      <span>{c.contact_person}</span>
                    </p>
                  )}
                </div>
                {c.state && (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                    {c.state}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                {c.mobile && (
                  <span className="flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" /> {c.mobile}
                  </span>
                )}
                {c.gstin && <span>GSTIN: {c.gstin}</span>}
              </div>
            </button>
          ))
        )}
        {visibleCount < filtered.length && (
          <div ref={sentinelRef} className="py-3 text-center text-xs text-slate-400">
            Loading more customers...
          </div>
        )}
      </div>

      {/* Customer Details Bottom Sheet */}
      <BottomSheet
        open={Boolean(detailCustomer)}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer?.company_name || 'Customer Details'}
        subtitle={detailCustomer?.contact_person || undefined}
        footer={
          detailCustomer && (
            <div className="flex flex-col gap-2">
              {onCreateInvoiceForCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    const c = detailCustomer;
                    setDetailCustomer(null);
                    onCreateInvoiceForCustomer(c);
                  }}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700"
                >
                  <Plus className="h-4 w-4" /> Create Invoice for Customer
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(detailCustomer)}
                  className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 active:bg-slate-200"
                >
                  <Pencil className="h-4 w-4" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(detailCustomer)}
                  className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-semibold text-rose-700 active:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </div>
            </div>
          )
        }
      >
        {detailCustomer && (
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <p className="text-xs text-slate-500">Company</p>
                <p className="font-medium text-slate-900">{detailCustomer.company_name}</p>
              </div>
            </div>
            {detailCustomer.contact_person && (
              <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-500">Contact Person</p>
                  <p className="font-medium text-slate-900">{detailCustomer.contact_person}</p>
                </div>
              </div>
            )}
            {detailCustomer.mobile && (
              <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-500">Mobile</p>
                  <a href={`tel:${detailCustomer.mobile}`} className="font-medium text-sky-700">
                    {detailCustomer.mobile}
                  </a>
                </div>
              </div>
            )}
            {detailCustomer.email && (
              <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-500">Email</p>
                  <p className="font-medium text-slate-900">{detailCustomer.email}</p>
                </div>
              </div>
            )}
            {(detailCustomer.address || detailCustomer.state) && (
              <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div>
                  <p className="text-xs text-slate-500">Address & State</p>
                  <p className="font-medium text-slate-900">
                    {[detailCustomer.address, detailCustomer.state].filter(Boolean).join(', ')}
                  </p>
                </div>
              </div>
            )}
            {detailCustomer.gstin && (
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">GSTIN</p>
                <p className="font-mono font-medium text-slate-900">{detailCustomer.gstin}</p>
              </div>
            )}
            {detailCustomer.notes && (
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Notes</p>
                <p className="text-slate-800">{detailCustomer.notes}</p>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Add / Edit Customer Form Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? 'Edit Customer' : 'Add New Customer'}
        fullScreen
        footer={
          <button
            type="submit"
            form="customer-form"
            disabled={saving}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Customer'}
          </button>
        }
      >
        <form id="customer-form" onSubmit={handleSubmit} className="space-y-3.5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Company Name *</label>
            <input
              type="text"
              required
              value={form.company_name || ''}
              onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              placeholder="e.g. Doon School Maninagar"
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Contact Person</label>
            <input
              type="text"
              value={form.contact_person || ''}
              onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
              placeholder="e.g. Jeetu Bhai"
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Mobile Number</label>
              <input
                type="tel"
                inputMode="tel"
                value={form.mobile || ''}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="10-digit mobile"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input
                type="email"
                inputMode="email"
                value={form.email || ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="customer@example.com"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Address</label>
            <textarea
              rows={2}
              value={form.address || ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Street, area, city"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">GSTIN</label>
              <input
                type="text"
                value={form.gstin || ''}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="24ABCDE1234F1Z5"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base uppercase focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">State</label>
              <input
                type="text"
                value={form.state || ''}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                placeholder="Gujarat"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional customer notes"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
