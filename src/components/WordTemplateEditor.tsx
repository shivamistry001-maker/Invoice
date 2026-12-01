import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  RotateCcw,
  Save,
  Upload,
  AlertTriangle,
  Check,
} from 'lucide-react';
import type { BusinessProfile, Invoice, TemplateConfig, WordTemplate } from '../types';
import { applyTemplateConfigToDocx, inspectDocxTemplate } from '../utils/docxEngine';
import { triggerBlobDownload } from '../utils/shareUtils';
import { useKeyboardOpen } from '../utils/uiHooks';
import { InvoicePaperPreview } from './InvoicePaperPreview';

interface WordTemplateEditorProps {
  template: WordTemplate;
  businessProfile: BusinessProfile;
  sampleInvoice?: Invoice;
  onBack: () => void;
  onSaveTemplate: (
    id: string,
    payload: { name: string; docx_base64: string; config: TemplateConfig }
  ) => Promise<WordTemplate>;
  onResetTemplate: () => Promise<WordTemplate>;
}

export const WordTemplateEditor: React.FC<WordTemplateEditorProps> = ({
  template,
  businessProfile,
  sampleInvoice,
  onBack,
  onSaveTemplate,
  onResetTemplate,
}) => {
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [config, setConfig] = useState<TemplateConfig>({ ...template.config });
  const [docxBase64, setDocxBase64] = useState<string>(template.docx_base64);
  const [templateName, setTemplateName] = useState<string>(template.name);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const keyboardOpen = useKeyboardOpen();

  const previewSample: Invoice = useMemo(
    () =>
      sampleInvoice || {
        id: 'sample',
        invoice_number: '2021',
        invoice_date: '2026-11-30',
        customer_company_name: 'Doon School Maninagar',
        customer_contact_person: 'Jeetu Bhai',
        customer_mobile: '',
        customer_email: '',
        customer_address: '',
        customer_gstin: '',
        customer_state: 'Gujarat',
        lr_no: '',
        transport_name: '',
        eway_bill_no: '',
        eway_bill_valid_upto: '',
        pricing_mode: 'exclusive',
        tax_mode: 'none',
        discount_type: 'fixed',
        discount_value: 0,
        additional_charges: 0,
        additional_charges_label: 'Additional Charges',
        round_off: 0,
        auto_round_off: true,
        subtotal: 11200,
        discount_amount: 0,
        taxable_value: 11200,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        gst_total: 0,
        total_amount: 11200,
        amount_in_words: 'Rupees Eleven Thousand Two Hundred Only',
        paid_amount: 0,
        outstanding_amount: 11200,
        payment_status: 'Unpaid',
        bank_details: config.bankDetailsText,
        terms: [
          { label: config.term1Label, text: config.term1Text },
          { label: config.term2Label, text: config.term2Text },
        ],
        notes: '',
        items: [
          {
            id: 's1',
            sort_order: 1,
            description: 'Rack for wheel',
            quantity: 12,
            unit: '-',
            rate: 625,
            gst_rate: 0,
            tax_treatment: 'non_gst',
            taxable_amount: 7500,
            gst_amount: 0,
            line_total: 7500,
          },
          {
            id: 's2',
            sort_order: 2,
            description: 'Cat 6 Cable',
            quantity: 100,
            unit: 'M',
            rate: 17,
            gst_rate: 0,
            tax_treatment: 'non_gst',
            taxable_amount: 1700,
            gst_amount: 0,
            line_total: 1700,
          },
          {
            id: 's3',
            sort_order: 3,
            description: 'Server Fitting Labour Cost',
            quantity: 0,
            unit: '-',
            rate: 2000,
            gst_rate: 0,
            tax_treatment: 'non_gst',
            taxable_amount: 2000,
            gst_amount: 0,
            line_total: 2000,
          },
        ],
        payments: [],
      },
    [sampleInvoice, config]
  );

  const handleUploadDocx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const base64 = btoa(binary);
    const inspection = await inspectDocxTemplate(base64);
    if (!inspection.valid) {
      setWarnings(inspection.warnings);
      return;
    }
    setDocxBase64(base64);
    setTemplateName(file.name.replace(/\.docx$/i, ''));
    setWarnings(inspection.warnings);
    if (inspection.extractedConfig.businessName) {
      setConfig((c) => ({ ...c, businessName: inspection.extractedConfig.businessName! }));
    }
    setStatusMsg('DOCX uploaded! Review fields and tap Save Template.');
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg('');
    try {
      const updatedDocx = await applyTemplateConfigToDocx(docxBase64, config);
      setDocxBase64(updatedDocx);
      await onSaveTemplate(template.id, {
        name: templateName,
        docx_base64: updatedDocx,
        config,
      });
      setStatusMsg('Word template (.docx) saved!');
      setTimeout(() => setStatusMsg(''), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadWord = async () => {
    const updatedDocx = await applyTemplateConfigToDocx(docxBase64, config);
    const bin = atob(updatedDocx);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    triggerBlobDownload(blob, `${templateName || 'Live-Security-Template'}.docx`);
  };

  const handleReset = async () => {
    if (!window.confirm('Restore the original Doon School-BIl.docx template?')) return;
    const reset = await onResetTemplate();
    setDocxBase64(reset.docx_base64);
    setConfig(reset.config);
    setTemplateName(reset.name);
    setWarnings([]);
    setStatusMsg('Original Word template restored.');
  };

  return (
    <div className="pb-sticky-safe space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-slate-900">Word Template Editor</h1>
            <p className="truncate text-xs text-slate-500">{templateName}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReset}
          aria-label="Restore original DOCX"
          className="flex h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 active:bg-slate-200"
        >
          <RotateCcw className="h-4 w-4" /> Reset
        </button>
      </div>

      {/* Upload / Download Bar */}
      <div className="grid grid-cols-2 gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={handleUploadDocx}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 active:bg-slate-100"
        >
          <Upload className="h-4 w-4 text-sky-600" /> Upload DOCX
        </button>
        <button
          type="button"
          onClick={handleDownloadWord}
          className="flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 active:bg-slate-100"
        >
          <Download className="h-4 w-4 text-sky-600" /> Download Word
        </button>
      </div>

      {warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Template Compatibility Notice</span>
          </div>
          {warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
          <p className="font-medium">
            Tip: Use "Download Word" above to edit advanced layouts safely in Microsoft Word.
          </p>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Mobile Edit / Preview Switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setTab('edit')}
          className={`min-h-[42px] rounded-lg text-sm font-semibold ${
            tab === 'edit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Edit Fields
        </button>
        <button
          type="button"
          onClick={() => setTab('preview')}
          className={`min-h-[42px] rounded-lg text-sm font-semibold ${
            tab === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Live A4 Preview
        </button>
      </div>

      {tab === 'preview' ? (
        <InvoicePaperPreview
          invoice={previewSample}
          businessProfile={businessProfile}
          config={config}
        />
      ) : (
        <div className="space-y-4">
          {/* Header Block */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Header & Business Info</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Header Title</label>
              <input
                type="text"
                value={config.businessName}
                onChange={(e) => setConfig({ ...config, businessName: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Address Text</label>
              <input
                type="text"
                value={config.addressText}
                onChange={(e) => setConfig({ ...config, addressText: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Mobile Text</label>
                <input
                  type="tel"
                  value={config.mobileText}
                  onChange={(e) => setConfig({ ...config, mobileText: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Email Text</label>
                <input
                  type="email"
                  value={config.emailText}
                  onChange={(e) => setConfig({ ...config, emailText: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Field Labels & Headings */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Labels & Table Headings</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Company Label</label>
                <input
                  type="text"
                  value={config.companyLabel}
                  onChange={(e) => setConfig({ ...config, companyLabel: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Contact Label</label>
                <input
                  type="text"
                  value={config.contactLabel}
                  onChange={(e) => setConfig({ ...config, contactLabel: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Invoice No Label</label>
                <input
                  type="text"
                  value={config.invoiceNoLabel}
                  onChange={(e) => setConfig({ ...config, invoiceNoLabel: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">State Tax Heading</label>
                <input
                  type="text"
                  value={config.stateTaxLabel}
                  onChange={(e) => setConfig({ ...config, stateTaxLabel: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Qty Column</label>
                <input
                  type="text"
                  value={config.colQuantity}
                  onChange={(e) => setConfig({ ...config, colQuantity: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">MOU Column</label>
                <input
                  type="text"
                  value={config.colMou}
                  onChange={(e) => setConfig({ ...config, colMou: e.target.value })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Bank, Terms & Signature */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Bank, Terms & Signature</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Default Bank Details</label>
              <input
                type="text"
                value={config.bankDetailsText}
                onChange={(e) => setConfig({ ...config, bankDetailsText: e.target.value })}
                placeholder="Bank Name, A/C, IFSC"
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Payment Term</label>
              <input
                type="text"
                value={config.term1Text}
                onChange={(e) => setConfig({ ...config, term1Text: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Warranty Term</label>
              <input
                type="text"
                value={config.term2Text}
                onChange={(e) => setConfig({ ...config, term2Text: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Signature Name</label>
              <input
                type="text"
                value={config.signatureName}
                onChange={(e) => setConfig({ ...config, signatureName: e.target.value })}
                className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Toggle Supported Fields & Formatting */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Fields & Formatting</h2>
            {[
              { key: 'showLrNo', label: 'Show LR/NO Row' },
              { key: 'showTransport', label: 'Show Transport Row' },
              { key: 'showEwayBill', label: 'Show E-way Bill Rows' },
              { key: 'showGstColumn', label: 'Show GST Column' },
              { key: 'showMouColumn', label: 'Show MOU Column' },
              { key: 'showTaxSummary', label: 'Show Tax Summary Table' },
              { key: 'showBankDetails', label: 'Show Bank Details Row' },
              { key: 'showTerms', label: 'Show Terms & Conditions' },
            ].map((toggle) => {
              const checked = Boolean(config[toggle.key as keyof TemplateConfig]);
              return (
                <div key={toggle.key} className="flex items-center justify-between py-1">
                  <span className="text-sm text-slate-700">{toggle.label}</span>
                  <button
                    type="button"
                    onClick={() => setConfig({ ...config, [toggle.key]: !checked })}
                    className={`h-8 w-14 rounded-full p-1 transition ${
                      checked ? 'bg-sky-600' : 'bg-slate-300'
                    }`}
                  >
                    <div
                      className={`h-6 w-6 rounded-full bg-white transition ${
                        checked ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Header Shade Hex
                </label>
                <input
                  type="text"
                  value={config.headerShadeHex}
                  onChange={(e) =>
                    setConfig({ ...config, headerShadeHex: e.target.value.replace('#', '') })
                  }
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base uppercase focus:border-sky-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Body Font Size (pt)
                </label>
                <input
                  type="number"
                  min={8}
                  max={14}
                  value={config.fontSizePt}
                  onChange={(e) => setConfig({ ...config, fontSizePt: Number(e.target.value || 11) })}
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-base focus:border-sky-600 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Save Template Bar */}
      {!keyboardOpen && (
      <div className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-xs safe-bottom md:left-60">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="btn-press flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? 'Saving DOCX Template...' : 'Save Word Template'}</span>
        </button>
      </div>
      )}
    </div>
  );
};
