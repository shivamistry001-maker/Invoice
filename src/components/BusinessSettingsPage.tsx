import React, { useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Check, Lock, Hash } from 'lucide-react';
import type { BusinessProfile, InvoiceNumbering } from '../types';
import { useKeyboardOpen } from '../utils/uiHooks';

interface BusinessSettingsPageProps {
  profile: BusinessProfile;
  numbering: InvoiceNumbering;
  onBack: () => void;
  onSaveProfile: (profile: Partial<BusinessProfile>) => Promise<BusinessProfile>;
  onSaveNumbering: (numbering: Partial<InvoiceNumbering>) => Promise<InvoiceNumbering>;
  onUpdatePin: (pin: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export const BusinessSettingsPage: React.FC<BusinessSettingsPageProps> = ({
  profile,
  numbering,
  onBack,
  onSaveProfile,
  onSaveNumbering,
  onUpdatePin,
  onLogout,
}) => {
  const [form, setForm] = useState<BusinessProfile>({ ...profile });
  const [numForm, setNumForm] = useState<InvoiceNumbering>({ ...numbering });
  const [openSection, setOpenSection] = useState<'biz' | 'bank' | 'terms' | 'num' | 'sec'>('biz');
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const keyboardOpen = useKeyboardOpen();

  const handleImagePick = (field: 'logo_data_url' | 'signature_data_url') => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setForm((f) => ({ ...f, [field]: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setSavedMsg('');
    try {
      await onSaveProfile(form);
      const updatedNum = await onSaveNumbering(numForm);
      setNumForm(updatedNum);
      if (newPin.trim().length >= 4) {
        await onUpdatePin(newPin.trim());
        setNewPin('');
      }
      setSavedMsg('Settings saved permanently!');
      setTimeout(() => setSavedMsg(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const renderSection = (
    id: typeof openSection,
    title: string,
    children: React.ReactNode
  ) => {
    const isOpen = openSection === id;
    return (
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenSection(isOpen ? 'biz' : id)}
          className="flex min-h-[54px] w-full items-center justify-between px-4 text-left font-bold text-slate-900"
        >
          <span className="text-sm">{title}</span>
          {isOpen ? (
            <ChevronUp className="h-5 w-5 text-slate-500" />
          ) : (
            <ChevronDown className="h-5 w-5 text-slate-500" />
          )}
        </button>
        {isOpen && <div className="space-y-3 border-t border-slate-100 p-4">{children}</div>}
      </div>
    );
  };

  const previewExample = `${numForm.prefix}${numForm.separator}${
    numForm.include_year ? `${new Date().getFullYear()}${numForm.separator}` : ''
  }${String(numForm.next_seq).padStart(numForm.pad_length || 3, '0')}`;

  return (
    <div className="pb-sticky-safe space-y-3.5">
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
            <h1 className="text-lg font-bold text-slate-900">Business Settings</h1>
            <p className="text-xs text-slate-500">Live Security System profile</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 active:bg-slate-200"
        >
          <Lock className="h-4 w-4" /> Lock App
        </button>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
          <Check className="h-4 w-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      {renderSection(
        'biz',
        'Business Profile & Contact',
        <>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Business Name</label>
            <input
              type="text"
              value={form.business_name}
              onChange={(e) => setForm({ ...form, business_name: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Mobile Number</label>
              <input
                type="tel"
                inputMode="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
              <input
                type="email"
                inputMode="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">GSTIN</label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base uppercase focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">PAN</label>
              <input
                type="text"
                value={form.pan}
                onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base uppercase focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
        </>
      )}

      {renderSection(
        'bank',
        'Bank Details, UPI, Logo & Signature',
        <>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Bank Details</label>
            <textarea
              rows={2}
              value={form.bank_details}
              onChange={(e) => setForm({ ...form, bank_details: e.target.value })}
              placeholder="Bank Name, A/C Number, IFSC Code"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">UPI ID</label>
            <input
              type="text"
              value={form.upi_id}
              onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
              placeholder="name@upi"
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Signature Name</label>
            <input
              type="text"
              value={form.signature_name}
              onChange={(e) => setForm({ ...form, signature_name: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Business Logo</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleImagePick('logo_data_url')}
                className="block w-full text-xs text-slate-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Signature Image</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleImagePick('signature_data_url')}
                className="block w-full text-xs text-slate-500"
              />
            </div>
          </div>
        </>
      )}

      {renderSection(
        'terms',
        'Default Payment & Warranty Terms',
        <>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Default Payment Terms
            </label>
            <input
              type="text"
              value={form.default_payment_terms}
              onChange={(e) => setForm({ ...form, default_payment_terms: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Default Warranty Terms
            </label>
            <input
              type="text"
              value={form.default_warranty_terms}
              onChange={(e) => setForm({ ...form, default_warranty_terms: e.target.value })}
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
        </>
      )}

      {renderSection(
        'num',
        'Automatic Invoice Numbering',
        <>
          <div className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
            <Hash className="h-4 w-4 text-sky-600" />
            <span>Next Invoice Number: {previewExample}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Prefix</label>
              <input
                type="text"
                value={numForm.prefix}
                onChange={(e) => setNumForm({ ...numForm, prefix: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Next Sequence</label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={numForm.next_seq}
                onChange={(e) => setNumForm({ ...numForm, next_seq: Number(e.target.value || 1) })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-sm text-slate-700">Include Year (e.g. 2026)</span>
            <button
              type="button"
              onClick={() => setNumForm({ ...numForm, include_year: !numForm.include_year })}
              className={`h-8 w-14 rounded-full p-1 transition ${
                numForm.include_year ? 'bg-sky-600' : 'bg-slate-300'
              }`}
            >
              <div
                className={`h-6 w-6 rounded-full bg-white transition ${
                  numForm.include_year ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </>
      )}

      {renderSection(
        'sec',
        'App PIN Security',
        <>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Change 4-Digit Quick PIN (leave blank to keep current)
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="New PIN (min 4 digits)"
              className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
            />
          </div>
        </>
      )}

      {!keyboardOpen && (
      <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-xs safe-bottom md:left-60">
        <button
          type="button"
          onClick={handleSaveAll}
          disabled={saving}
          className="btn-press flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
        >
          {saving ? 'Saving Settings...' : 'Save Business Settings'}
        </button>
      </div>
      )}
    </div>
  );
};
