import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  FileText,
  Plus,
  Users,
  Menu,
  Package,
  FileEdit,
  Settings,
  DatabaseBackup,
  ChevronRight,
  WifiOff,
  Download,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  AppTab,
  BusinessProfile,
  Customer,
  Invoice,
  InvoiceNumbering,
  MoreSubPage,
  Product,
  WordTemplate,
} from './types';
import { api, getAuthToken, setAuthToken } from './services/api';
import { getSyncQueue, idbGet, idbSet } from './utils/offlineDb';
import { shareInvoicePdfOnWhatsApp, triggerBlobDownload } from './utils/shareUtils';
import { useKeyboardOpen } from './utils/uiHooks';
import { AuthScreen } from './components/AuthScreen';
import { ActionBusyBanner, DashboardSkeleton } from './components/Skeletons';
import { HomeDashboard } from './components/HomeDashboard';
import { InvoicesPage } from './components/InvoicesPage';
import { CustomersPage } from './components/CustomersPage';
import { ProductsPage } from './components/ProductsPage';
import { InvoiceCreator, type InvoiceDraftState } from './components/InvoiceCreator';
import { WordTemplateEditor } from './components/WordTemplateEditor';
import { BusinessSettingsPage } from './components/BusinessSettingsPage';
import { BackupRestorePage } from './components/BackupRestorePage';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  const [authed, setAuthed] = useState<boolean>(() => Boolean(getAuthToken()));
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);

  const [tab, setTab] = useState<AppTab>('home');
  const [moreSubPage, setMoreSubPage] = useState<MoreSubPage>('menu');
  const [invoiceFilter, setInvoiceFilter] = useState<string>('All');

  const [businessProfile, setBusinessProfile] = useState<BusinessProfile | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [templates, setTemplates] = useState<WordTemplate[]>([]);
  const [numbering, setNumbering] = useState<InvoiceNumbering | null>(null);

  const [creatorDraft, setCreatorDraft] = useState<Partial<InvoiceDraftState> | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<Invoice | null>(null);
  const [savedDraftPrompt, setSavedDraftPrompt] = useState<InvoiceDraftState | null>(null);
  const [toast, setToast] = useState<{ title: string; body?: string } | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const keyboardOpen = useKeyboardOpen();

  const showToast = useCallback((title: string, body?: string) => {
    setToast({ title, body });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadBootstrap = useCallback(async () => {
    if (!getAuthToken()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const { data, fromCache: cached } = await api.bootstrap();
      setBusinessProfile(data.businessProfile);
      setCustomers(data.customers);
      setProducts(data.products);
      setInvoices(data.invoices);
      setTemplates(data.templates);
      setNumbering(data.numbering);
      setFromCache(cached);
      const q = await getSyncQueue();
      setPendingSyncCount(q.length);

      const unsaved = await idbGet<InvoiceDraftState>('active_invoice_draft');
      if (unsaved && (unsaved.customer_company_name || (unsaved.items && unsaved.items.length > 0))) {
        setSavedDraftPrompt(unsaved);
      }
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) {
        setAuthToken('');
        setAuthed(false);
      } else {
        setLoadError((err as Error).message || 'Could not load billing data');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authed) loadBootstrap();
    else setLoading(false);
  }, [authed, loadBootstrap]);

  // Network listeners + offline queue auto-sync
  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      const synced = await api.flushOfflineQueue();
      if (synced > 0) {
        showToast(`Synced ${synced} offline item(s)`);
        loadBootstrap();
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadBootstrap, showToast]);

  // PWA Install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Android Back Navigation support via browser history state
  const navigateTo = useCallback((nextTab: AppTab, nextMore: MoreSubPage = 'menu') => {
    window.history.pushState({ tab: nextTab, more: nextMore }, '');
    setTab(nextTab);
    setMoreSubPage(nextMore);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    window.history.replaceState({ tab: 'home', more: 'menu' }, '');
    const onPopState = (e: PopStateEvent) => {
      if (selectedInvoice) {
        setSelectedInvoice(null);
        return;
      }
      if (paymentModalInvoice) {
        setPaymentModalInvoice(null);
        return;
      }
      const st = e.state as { tab?: AppTab; more?: MoreSubPage } | null;
      if (st?.tab) {
        setTab(st.tab);
        setMoreSubPage(st.more || 'menu');
      } else {
        setTab('home');
        setMoreSubPage('menu');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [selectedInvoice, paymentModalInvoice]);

  const activeTemplate = templates.find((t) => t.is_default) || templates[0];

  const handleSaveCustomer = async (cust: Partial<Customer>) => {
    const saved = await api.saveCustomer(cust);
    setCustomers((prev) => {
      const idx = prev.findIndex((c) => c.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    return saved;
  };

  const handleDeleteCustomer = async (id: string) => {
    await api.deleteCustomer(id);
    setCustomers((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSaveProduct = async (prod: Partial<Product>) => {
    const saved = await api.saveProduct(prod);
    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    return saved;
  };

  const handleDeleteProduct = async (id: string) => {
    await api.deleteProduct(id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveInvoice = async (inv: Partial<Invoice>) => {
    const res = await api.saveInvoice(inv);
    setInvoices((prev) => {
      const idx = prev.findIndex((i) => i.id === res.invoice.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = res.invoice;
        return next;
      }
      return [res.invoice, ...prev];
    });
    if (res.numbering) setNumbering(res.numbering);
    if (res.offlineQueued) {
      const q = await getSyncQueue();
      setPendingSyncCount(q.length);
      showToast('Saved offline', 'Will sync automatically when internet returns.');
    } else {
      showToast('Invoice saved successfully', `#${res.invoice.invoice_number}`);
    }
    return res.invoice;
  };

  const handleDeleteInvoice = async (id: string) => {
    await api.deleteInvoice(id);
    setInvoices((prev) => prev.filter((i) => i.id !== id));
  };

  const handleAddPayment = async (
    invoiceId: string,
    pay: {
      amount: number;
      payment_date: string;
      payment_method: string;
      transaction_ref: string;
      notes: string;
    }
  ) => {
    const updated = await api.addPayment(invoiceId, pay);
    setInvoices((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    showToast('Payment recorded successfully', `Status: ${updated.payment_status}`);
  };

  const handleDeletePayment = async (paymentId: string) => {
    const updated = await api.deletePayment(paymentId);
    setInvoices((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
  };

  const handleDownloadWord = async (inv: Invoice) => {
    if (!businessProfile || !activeTemplate || busyMessage) return;
    setBusyMessage('Preparing your Word invoice...');
    try {
      const { generateInvoiceDocx, getInvoiceDocxFilename } = await import('./utils/docxEngine');
      const blob = await generateInvoiceDocx(
        activeTemplate.docx_base64,
        inv,
        businessProfile,
        activeTemplate.config
      );
      const filename = getInvoiceDocxFilename(inv.invoice_number);
      triggerBlobDownload(blob, filename);
      showToast('Word Invoice Downloaded', filename);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDownloadPdf = async (inv: Invoice) => {
    if (!businessProfile || !activeTemplate || busyMessage) return;
    setBusyMessage('Preparing your invoice PDF...');
    try {
      const { generateInvoicePdfBlob, getInvoicePdfFilename } = await import('./utils/pdfGenerator');
      const blob = generateInvoicePdfBlob(inv, businessProfile, activeTemplate.config);
      const filename = getInvoicePdfFilename(inv.invoice_number);
      triggerBlobDownload(blob, filename);
      showToast('PDF Downloaded', filename);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleShareWhatsApp = async (inv: Invoice) => {
    if (!businessProfile || !activeTemplate || busyMessage) return;
    setBusyMessage('Preparing PDF for sharing...');
    try {
      const { generateInvoicePdfBlob, getInvoicePdfFilename } = await import('./utils/pdfGenerator');
      const pdfBlob = generateInvoicePdfBlob(inv, businessProfile, activeTemplate.config);
      const filename = getInvoicePdfFilename(inv.invoice_number);
      const result = await shareInvoicePdfOnWhatsApp({
        pdfBlob,
        filename,
        customerMobile: inv.customer_mobile,
        invoiceNumber: inv.invoice_number,
        businessName: businessProfile.business_name,
      });
      if (result.mode === 'fallback_download_and_whatsapp') {
        showToast(
          'PDF Downloaded & WhatsApp Opened',
          `Attach "${result.filename}" from your Downloads folder inside the WhatsApp chat.`
        );
      } else if (result.mode === 'native_file_share') {
        showToast('Share Sheet Opened', `Select WhatsApp to send ${result.filename}`);
      }
    } finally {
      setBusyMessage(null);
    }
  };

  const startNewInvoice = (prefill?: Partial<InvoiceDraftState>) => {
    setCreatorDraft(prefill || null);
    navigateTo('create');
  };

  const openEditInvoice = (inv: Invoice) => {
    setCreatorDraft({
      id: inv.id,
      invoice_number: inv.invoice_number,
      invoice_date: inv.invoice_date,
      customer_id: inv.customer_id,
      customer_company_name: inv.customer_company_name,
      customer_contact_person: inv.customer_contact_person,
      customer_mobile: inv.customer_mobile,
      customer_email: inv.customer_email,
      customer_address: inv.customer_address,
      customer_gstin: inv.customer_gstin,
      customer_state: inv.customer_state,
      lr_no: inv.lr_no,
      transport_name: inv.transport_name,
      eway_bill_no: inv.eway_bill_no,
      eway_bill_valid_upto: inv.eway_bill_valid_upto,
      pricing_mode: inv.pricing_mode,
      tax_mode: inv.tax_mode,
      discount_type: inv.discount_type,
      discount_value: inv.discount_value,
      additional_charges: inv.additional_charges,
      additional_charges_label: inv.additional_charges_label,
      auto_round_off: inv.auto_round_off,
      manual_round_off: inv.round_off,
      bank_details: inv.bank_details,
      terms: inv.terms,
      notes: inv.notes,
      items: inv.items,
    });
    navigateTo('create');
  };

  const openDuplicateInvoice = (inv: Invoice) => {
    setCreatorDraft({
      invoice_number: numbering?.previewNext || '',
      invoice_date: new Date().toISOString().slice(0, 10),
      customer_id: inv.customer_id,
      customer_company_name: inv.customer_company_name,
      customer_contact_person: inv.customer_contact_person,
      customer_mobile: inv.customer_mobile,
      customer_email: inv.customer_email,
      customer_address: inv.customer_address,
      customer_gstin: inv.customer_gstin,
      customer_state: inv.customer_state,
      lr_no: inv.lr_no,
      transport_name: inv.transport_name,
      pricing_mode: inv.pricing_mode,
      tax_mode: inv.tax_mode,
      discount_type: inv.discount_type,
      discount_value: inv.discount_value,
      additional_charges: inv.additional_charges,
      additional_charges_label: inv.additional_charges_label,
      auto_round_off: inv.auto_round_off,
      manual_round_off: inv.round_off,
      bank_details: inv.bank_details,
      terms: inv.terms,
      items: inv.items.map((it, i) => ({
        ...it,
        id: `dup-${Date.now()}-${i}`,
      })),
    });
    navigateTo('create');
  };

  if (!authed) {
    return <AuthScreen onSuccess={() => setAuthed(true)} />;
  }

  if (loading || !businessProfile || !activeTemplate || !numbering) {
    return (
      <div className="mx-auto max-w-md space-y-4 p-5 safe-top">
        {loadError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 space-y-3">
            <p className="font-semibold">{loadError}</p>
            <button
              type="button"
              onClick={loadBootstrap}
              className="h-11 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white"
            >
              Retry
            </button>
          </div>
        ) : (
          <DashboardSkeleton />
        )}
      </div>
    );
  }

  const hideBottomNav =
    tab === 'create' || (tab === 'more' && moreSubPage !== 'menu');

  return (
    <div className="min-h-[100dvh] bg-white text-slate-900 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-slate-200 md:bg-slate-50/70 md:p-4">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">
              {businessProfile.business_name}
            </p>
            <p className="text-[11px] text-slate-500">Billing Manager</p>
          </div>
        </div>

        <nav className="space-y-1">
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'invoices', label: 'Invoices', icon: FileText },
            { id: 'create', label: 'Create Invoice', icon: Plus },
            { id: 'customers', label: 'Customers', icon: Users },
            { id: 'more', label: 'More', icon: Menu },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'create') startNewInvoice();
                  else navigateTo(item.id as AppTab, 'menu');
                }}
                className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="mx-auto w-full min-w-0 max-w-2xl flex-1 px-4 pt-3 safe-top">
        {/* Offline / Cache / Install Banners */}
        {(!isOnline || fromCache) && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Offline mode — drafts are saved locally on your device.
              </span>
            </div>
          </div>
        )}

        {installEvent && tab === 'home' && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
            <span className="font-medium">Install app on Android home screen</span>
            <button
              type="button"
              onClick={async () => {
                await installEvent.prompt();
                await installEvent.userChoice;
                setInstallEvent(null);
              }}
              className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-3 font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" /> Install
            </button>
          </div>
        )}

        {savedDraftPrompt && tab === 'home' && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-950">
            <div className="min-w-0">
              <p className="font-bold">Unsaved Invoice Draft</p>
              <p className="truncate text-slate-600">
                {savedDraftPrompt.customer_company_name || 'Draft'} · {savedDraftPrompt.items.length} item(s)
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const d = savedDraftPrompt;
                  setSavedDraftPrompt(null);
                  startNewInvoice(d);
                }}
                className="min-h-[36px] rounded-lg bg-sky-600 px-3 font-semibold text-white"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={async () => {
                  await idbSet('active_invoice_draft', null);
                  setSavedDraftPrompt(null);
                }}
                aria-label="Discard draft"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div
          key={`${tab}-${moreSubPage}`}
          className={`anim-page ${hideBottomNav ? '' : 'pb-nav-safe'}`}
        >
          {tab === 'home' && (
            <HomeDashboard
              businessProfile={businessProfile}
              invoices={invoices}
              onCreateInvoice={() => startNewInvoice()}
              onOpenSettings={() => navigateTo('more', 'settings')}
              onSelectInvoice={(inv) => {
                setSelectedInvoice(inv);
                navigateTo('invoices');
              }}
              onViewAllInvoices={(filter = 'All') => {
                setInvoiceFilter(filter);
                navigateTo('invoices');
              }}
              onRecordPayment={(inv) => {
                setPaymentModalInvoice(inv);
                navigateTo('invoices');
              }}
            />
          )}

          {tab === 'invoices' && (
            <InvoicesPage
              key={invoiceFilter}
              invoices={invoices}
              businessProfile={businessProfile}
              templateConfig={activeTemplate.config}
              initialFilter={invoiceFilter}
              selectedInvoice={selectedInvoice}
              onSelectInvoice={setSelectedInvoice}
              onEditInvoice={openEditInvoice}
              onDuplicateInvoice={openDuplicateInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onDownloadWord={handleDownloadWord}
              onDownloadPdf={handleDownloadPdf}
              onShareWhatsApp={handleShareWhatsApp}
              onAddPayment={handleAddPayment}
              onDeletePayment={handleDeletePayment}
              paymentModalInvoice={paymentModalInvoice}
              onSetPaymentModalInvoice={setPaymentModalInvoice}
              onCreateNew={() => startNewInvoice()}
            />
          )}

          {tab === 'create' && (
            <InvoiceCreator
              initialDraft={creatorDraft}
              customers={customers}
              products={products}
              businessProfile={businessProfile}
              templateConfig={activeTemplate.config}
              numbering={numbering}
              onCancel={() => navigateTo('home')}
              onSaveCustomer={handleSaveCustomer}
              onSaveInvoice={handleSaveInvoice}
              onDownloadWord={handleDownloadWord}
              onDownloadPdf={handleDownloadPdf}
              onShareWhatsApp={handleShareWhatsApp}
            />
          )}

          {tab === 'customers' && (
            <CustomersPage
              customers={customers}
              onSaveCustomer={handleSaveCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onCreateInvoiceForCustomer={(c) =>
                startNewInvoice({
                  customer_id: c.id,
                  customer_company_name: c.company_name,
                  customer_contact_person: c.contact_person,
                  customer_mobile: c.mobile,
                  customer_email: c.email,
                  customer_address: c.address,
                  customer_gstin: c.gstin,
                  customer_state: c.state,
                })
              }
            />
          )}

          {tab === 'more' && moreSubPage === 'menu' && (
            <div className="space-y-4 pb-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">More</h1>
                <p className="text-xs text-slate-500">
                  {businessProfile.business_name} · Tools & Settings
                </p>
              </div>
              <div className="space-y-2.5">
                {[
                  {
                    id: 'products',
                    title: 'Products & Services',
                    sub: `${products.length} saved items & rates`,
                    icon: Package,
                  },
                  {
                    id: 'template-editor',
                    title: 'Word Template Editor',
                    sub: 'Edit Doon School-BIl.docx fields & upload DOCX',
                    icon: FileEdit,
                  },
                  {
                    id: 'settings',
                    title: 'Business Settings',
                    sub: 'Profile, GSTIN, Bank/UPI, Terms, Invoice Numbering',
                    icon: Settings,
                  },
                  {
                    id: 'backup',
                    title: 'Backup & Restore',
                    sub: 'Export JSON backup, restore, offline sync',
                    icon: DatabaseBackup,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo('more', item.id as MoreSubPage)}
                      className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs active:bg-slate-50"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-base font-semibold text-slate-900">
                            {item.title}
                          </p>
                          <p className="truncate text-xs text-slate-500">{item.sub}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'more' && moreSubPage === 'products' && (
            <ProductsPage
              products={products}
              onBack={() => navigateTo('more', 'menu')}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
            />
          )}

          {tab === 'more' && moreSubPage === 'template-editor' && (
            <WordTemplateEditor
              template={activeTemplate}
              businessProfile={businessProfile}
              sampleInvoice={invoices[0]}
              onBack={() => navigateTo('more', 'menu')}
              onSaveTemplate={async (id, payload) => {
                const updated = await api.updateTemplate(id, payload);
                setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
                return updated;
              }}
              onResetTemplate={async () => {
                const reset = await api.resetTemplate();
                setTemplates((prev) => prev.map((t) => (t.id === reset.id ? reset : t)));
                return reset;
              }}
            />
          )}

          {tab === 'more' && moreSubPage === 'settings' && (
            <BusinessSettingsPage
              profile={businessProfile}
              numbering={numbering}
              onBack={() => navigateTo('more', 'menu')}
              onSaveProfile={async (p) => {
                const updated = await api.updateBusinessProfile(p);
                setBusinessProfile(updated);
                return updated;
              }}
              onSaveNumbering={async (n) => {
                const updated = await api.updateNumbering(n);
                setNumbering(updated);
                return updated;
              }}
              onUpdatePin={async (pin) => {
                await api.updateCredentials({ pin });
              }}
              onLogout={async () => {
                await api.logout();
                setAuthed(false);
              }}
            />
          )}

          {tab === 'more' && moreSubPage === 'backup' && (
            <BackupRestorePage
              pendingSyncCount={pendingSyncCount}
              onBack={() => navigateTo('more', 'menu')}
              onRefreshData={loadBootstrap}
            />
          )}
        </div>
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      {!hideBottomNav && !keyboardOpen && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs safe-bottom md:hidden"
        >
          <div className="mx-auto grid max-w-2xl grid-cols-5 items-end px-1 pt-1.5 pb-1">
            {[
              { id: 'home', label: 'Home', icon: Home },
              { id: 'invoices', label: 'Invoices', icon: FileText },
              { id: 'create', label: 'Create', icon: Plus, prominent: true },
              { id: 'customers', label: 'Customers', icon: Users },
              { id: 'more', label: 'More', icon: Menu },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              if (item.prominent) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => startNewInvoice()}
                    className="btn-press flex flex-col items-center justify-center pb-0.5"
                  >
                    <div className="-mt-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-md active:bg-sky-700">
                      <Icon className="h-6 w-6 stroke-[2.5]" />
                    </div>
                    <span className="mt-0.5 text-[11px] font-semibold text-sky-700">
                      {item.label}
                    </span>
                  </button>
                );
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'invoices') setInvoiceFilter('All');
                    navigateTo(item.id as AppTab, 'menu');
                  }}
                  className={`btn-press flex min-h-[48px] flex-col items-center justify-center rounded-xl py-1 ${
                    active ? 'text-sky-600' : 'text-slate-500'
                  }`}
                >
                  <Icon className={`h-5 w-5 transition-transform ${active ? 'scale-105 stroke-[2.25]' : ''}`} />
                  <span className="mt-0.5 text-[11px] font-medium">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <ActionBusyBanner message={busyMessage} />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="anim-toast fixed top-4 right-4 left-4 z-50 mx-auto max-w-md rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-lg safe-top"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{toast.title}</p>
              {toast.body && <p className="mt-0.5 text-xs text-slate-300">{toast.body}</p>}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
