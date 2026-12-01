import React, { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Search, Pencil, Trash2, Package } from 'lucide-react';
import type { Product, TaxTreatment } from '../types';
import { formatINR } from '../utils/calculations';
import { BottomSheet } from './BottomSheet';

interface ProductsPageProps {
  products: Product[];
  onBack: () => void;
  onSaveProduct: (product: Partial<Product>) => Promise<Product>;
  onDeleteProduct: (id: string) => Promise<void>;
}

const EMPTY_PRODUCT: Partial<Product> = {
  name: '',
  description: '',
  default_rate: 0,
  gst_rate: 0,
  tax_treatment: 'non_gst',
  unit: 'PCS',
  sku: '',
  category: 'Security Equipment',
};

export const ProductsPage: React.FC<ProductsPageProps> = ({
  products,
  onBack,
  onSaveProduct,
  onDeleteProduct,
}) => {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Partial<Product>>(EMPTY_PRODUCT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const openNew = () => {
    setForm(EMPTY_PRODUCT);
    setError('');
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setForm(p);
    setError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!String(form.name || '').trim()) {
      setError('Product name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSaveProduct(form);
      setFormOpen(false);
    } catch (err) {
      setError((err as Error).message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!window.confirm(`Delete product "${p.name}"?`)) return;
    await onDeleteProduct(p.id);
  };

  return (
    <div className="space-y-4 pb-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Products & Services</h1>
            <p className="text-xs text-slate-500">{products.length} catalogue items</p>
          </div>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="flex min-h-[46px] items-center gap-1 rounded-xl bg-sky-600 px-3.5 text-sm font-semibold text-white active:bg-sky-700"
        >
          <Plus className="h-4 w-4" />
          <span>Add</span>
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-3.5 left-3.5 h-5 w-5 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product, SKU, category..."
          className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pr-4 pl-11 text-base focus:border-sky-600 focus:bg-white focus:outline-none"
        />
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="anim-pop rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No products found.
          </div>
        ) : (
          filtered.map((p) => (
            <div
              key={p.id}
              className="list-card-opt rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 shrink-0 text-sky-600" />
                    <p className="truncate text-base font-semibold text-slate-900">{p.name}</p>
                  </div>
                  {p.description && p.description !== p.name && (
                    <p className="mt-1 text-xs text-slate-600">{p.description}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {formatINR(p.default_rate)} / {p.unit || 'PCS'}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5">
                      {p.tax_treatment === 'taxable'
                        ? `GST ${p.gst_rate}%`
                        : p.tax_treatment === 'exempt'
                          ? 'Exempt'
                          : 'Non-GST'}
                    </span>
                    {p.sku && <span>SKU: {p.sku}</span>}
                    {p.category && <span>· {p.category}</span>}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    aria-label={`Edit ${p.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 active:bg-slate-200"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(p)}
                    aria-label={`Delete ${p.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 active:bg-rose-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? 'Edit Product / Service' : 'Add Product / Service'}
        fullScreen
        footer={
          <button
            type="submit"
            form="product-form"
            disabled={saving}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Product'}
          </button>
        }
      >
        <form id="product-form" onSubmit={handleSubmit} className="space-y-3.5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Product / Service Name *</label>
            <input
              type="text"
              required
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Rack for wheel"
              className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
            <textarea
              rows={2}
              value={form.description || ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Appears on invoice item description"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Default Rate (₹)</label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={form.default_rate ?? 0}
                onChange={(e) => setForm({ ...form, default_rate: Number(e.target.value) })}
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Unit (MOU)</label>
              <input
                type="text"
                value={form.unit || ''}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                placeholder="PCS, M, JOB..."
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Tax Treatment</label>
              <select
                value={form.tax_treatment || 'non_gst'}
                onChange={(e) => setForm({ ...form, tax_treatment: e.target.value as TaxTreatment })}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base focus:border-sky-600 focus:outline-none"
              >
                <option value="non_gst">Non-GST</option>
                <option value="taxable">GST Taxable</option>
                <option value="exempt">GST Exempt</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">GST %</label>
              <select
                value={form.gst_rate ?? 0}
                disabled={form.tax_treatment !== 'taxable'}
                onChange={(e) => setForm({ ...form, gst_rate: Number(e.target.value) })}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base disabled:bg-slate-100 focus:border-sky-600 focus:outline-none"
              >
                <option value={0}>0%</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">SKU</label>
              <input
                type="text"
                value={form.sku || ''}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="Optional SKU"
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Category</label>
              <input
                type="text"
                value={form.category || ''}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="CCTV, Cables..."
                className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
