import type {
  BusinessProfile,
  Customer,
  Invoice,
  InvoiceNumbering,
  Product,
  TemplateConfig,
  UserAccount,
  WordTemplate,
} from '../types';
import {
  enqueueSyncItem,
  getSyncQueue,
  idbGet,
  idbSet,
  removeSyncItem,
} from '../utils/offlineDb';

const TOKEN_KEY = 'lss_auth_token';
const BOOTSTRAP_CACHE_KEY = 'lss_bootstrap_cache';

export interface BootstrapPayload {
  user: UserAccount;
  businessProfile: BusinessProfile;
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  templates: WordTemplate[];
  numbering: InvoiceNumbering;
}

export function getAuthToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAuthToken(token: string) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let msg =
      res.status === 404 && path.startsWith('/api/')
        ? 'Backend API not reachable (404). Start the server with "npm start" (not static-only hosting).'
        : `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // Ignore
    }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

export const api = {
  async login(body: { email?: string; password?: string; pin?: string; quickDemo?: boolean }) {
    const res = await apiFetch<{ token: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    setAuthToken(res.token);
    return res;
  },

  async logout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken('');
  },

  async updateCredentials(body: { pin?: string; newPassword?: string; name?: string }) {
    return apiFetch<{ ok: boolean }>('/api/auth/update-credentials', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async bootstrap(): Promise<{ data: BootstrapPayload; fromCache: boolean }> {
    try {
      const data = await apiFetch<BootstrapPayload>('/api/bootstrap');
      await idbSet(BOOTSTRAP_CACHE_KEY, data);
      return { data, fromCache: false };
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) throw err;
      const cached = await idbGet<BootstrapPayload>(BOOTSTRAP_CACHE_KEY);
      if (cached) return { data: cached, fromCache: true };
      throw err;
    }
  },

  async updateBusinessProfile(profile: Partial<BusinessProfile>) {
    return apiFetch<BusinessProfile>('/api/business-profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
  },

  async saveCustomer(customer: Partial<Customer>) {
    if (!navigator.onLine) {
      const tempId = customer.id || `offline-cust-${Date.now()}`;
      const payload = { ...customer, id: tempId };
      await enqueueSyncItem({
        id: `sync-${Date.now()}-${Math.random()}`,
        type: 'save_customer',
        payload,
        createdAt: new Date().toISOString(),
      });
      return payload as Customer;
    }
    if (customer.id && !customer.id.startsWith('offline-')) {
      return apiFetch<Customer>(`/api/customers/${customer.id}`, {
        method: 'PUT',
        body: JSON.stringify(customer),
      });
    }
    return apiFetch<Customer>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    });
  },

  async deleteCustomer(id: string) {
    return apiFetch<{ ok: boolean }>(`/api/customers/${id}`, { method: 'DELETE' });
  },

  async saveProduct(product: Partial<Product>) {
    if (!navigator.onLine) {
      const tempId = product.id || `offline-prod-${Date.now()}`;
      const payload = { ...product, id: tempId };
      await enqueueSyncItem({
        id: `sync-${Date.now()}-${Math.random()}`,
        type: 'save_product',
        payload,
        createdAt: new Date().toISOString(),
      });
      return payload as Product;
    }
    if (product.id && !product.id.startsWith('offline-')) {
      return apiFetch<Product>(`/api/products/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify(product),
      });
    }
    return apiFetch<Product>('/api/products', {
      method: 'POST',
      body: JSON.stringify(product),
    });
  },

  async deleteProduct(id: string) {
    return apiFetch<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE' });
  },

  async saveInvoice(invoice: Partial<Invoice>) {
    if (!navigator.onLine) {
      const tempId = invoice.id || `offline-inv-${Date.now()}`;
      const payload = { ...invoice, id: tempId };
      await enqueueSyncItem({
        id: `sync-inv-${tempId}`,
        type: 'save_invoice',
        payload,
        createdAt: new Date().toISOString(),
      });
      return { invoice: payload as Invoice, numbering: null, offlineQueued: true };
    }
    return apiFetch<{
      invoice: Invoice;
      numbering: InvoiceNumbering | null;
      offlineQueued?: boolean;
    }>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify(invoice),
    });
  },

  async deleteInvoice(id: string) {
    return apiFetch<{ ok: boolean }>(`/api/invoices/${id}`, { method: 'DELETE' });
  },

  async addPayment(
    invoiceId: string,
    payment: {
      amount: number;
      payment_date: string;
      payment_method: string;
      transaction_ref: string;
      notes: string;
    }
  ) {
    return apiFetch<Invoice>(`/api/invoices/${invoiceId}/payments`, {
      method: 'POST',
      body: JSON.stringify(payment),
    });
  },

  async deletePayment(paymentId: string) {
    return apiFetch<Invoice>(`/api/payments/${paymentId}`, { method: 'DELETE' });
  },

  async updateNumbering(numbering: Partial<InvoiceNumbering>) {
    return apiFetch<InvoiceNumbering>('/api/numbering', {
      method: 'PUT',
      body: JSON.stringify(numbering),
    });
  },

  async updateTemplate(id: string, body: { name?: string; docx_base64?: string; config?: TemplateConfig }) {
    return apiFetch<WordTemplate>(`/api/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  async resetTemplate() {
    return apiFetch<WordTemplate>('/api/templates/reset', { method: 'POST' });
  },

  async downloadBackup() {
    return apiFetch<Record<string, unknown>>('/api/backup');
  },

  async restoreBackup(data: Record<string, unknown>) {
    return apiFetch<{ ok: boolean }>('/api/restore', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async flushOfflineQueue(): Promise<number> {
    if (!navigator.onLine || !getAuthToken()) return 0;
    const queue = await getSyncQueue();
    let synced = 0;
    for (const item of queue) {
      try {
        if (item.type === 'save_customer') {
          await apiFetch('/api/customers', { method: 'POST', body: JSON.stringify(item.payload) });
        } else if (item.type === 'save_product') {
          await apiFetch('/api/products', { method: 'POST', body: JSON.stringify(item.payload) });
        } else if (item.type === 'save_invoice') {
          await apiFetch('/api/invoices', { method: 'POST', body: JSON.stringify(item.payload) });
        }
        await removeSyncItem(item.id);
        synced++;
      } catch {
        // Keep in queue for next retry unless conflict/fatal
      }
    }
    return synced;
  },
};
