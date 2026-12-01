import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureDatabaseReady,
  getDefaultDocxBase64,
  hashPassword,
  isPostgres,
  isVercel,
  queryAll,
  queryGet,
  queryRun,
  uid,
  verifyPassword,
  withTransaction,
} from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const AUTH_SECRET =
  process.env.AUTH_SECRET || 'live-security-system-billing-secret-2026-ahmedabad';

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Ensure DB schema + seed exist before handling any API request
app.use('/api', async (_req, res, next) => {
  try {
    await ensureDatabaseReady();
    next();
  } catch (err) {
    res.status(500).json({ error: err.message || 'Database initialization failed' });
  }
});

function createSignedToken(user) {
  const payload = {
    id: user.id,
    email: user.email,
    name: user.name,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    expiresAt: new Date(payload.exp).toISOString(),
  };
}

function verifySignedToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const user = verifySignedToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
  req.user = { id: user.id, email: user.email, name: user.name };
  req.token = token;
  next();
}

async function mapInvoiceRow(row, client = null) {
  if (!row) return null;
  const items = await queryAll(
    'SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC',
    [row.id],
    client
  );
  const payments = await queryAll(
    'SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date DESC, created_at DESC',
    [row.id],
    client
  );
  let terms = [];
  try {
    terms = JSON.parse(row.terms_json || '[]');
  } catch {
    terms = [];
  }
  return {
    ...row,
    auto_round_off: Boolean(row.auto_round_off),
    terms,
    items,
    payments,
  };
}

async function recalculateInvoicePayments(invoiceId, client = null) {
  const inv = await queryGet(
    'SELECT id, total_amount FROM invoices WHERE id = ?',
    [invoiceId],
    client
  );
  if (!inv) return null;
  const row = await queryGet(
    'SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE invoice_id = ?',
    [invoiceId],
    client
  );
  const paid = Math.round((Number(row?.paid || 0) + Number.EPSILON) * 100) / 100;
  const total = Math.round((Number(inv.total_amount || 0) + Number.EPSILON) * 100) / 100;
  const outstanding = Math.max(0, Math.round((total - paid + Number.EPSILON) * 100) / 100);
  let status = 'Unpaid';
  if (paid >= total && total > 0) status = 'Paid';
  else if (paid > 0 && paid < total) status = 'Partially Paid';
  else if (total === 0 && paid === 0) status = 'Paid';

  await queryRun(
    'UPDATE invoices SET paid_amount = ?, outstanding_amount = ?, payment_status = ?, updated_at = ? WHERE id = ?',
    [paid, outstanding, status, new Date().toISOString(), invoiceId],
    client
  );

  const updatedRow = await queryGet('SELECT * FROM invoices WHERE id = ?', [invoiceId], client);
  return mapInvoiceRow(updatedRow, client);
}

function formatNextInvoiceNumber(numbering) {
  const year = new Date().getFullYear();
  const seqStr = String(numbering.next_seq).padStart(Number(numbering.pad_length || 3), '0');
  const sep = numbering.separator ?? '-';
  if (numbering.include_year) {
    return `${numbering.prefix}${sep}${year}${sep}${seqStr}`;
  }
  return `${numbering.prefix}${sep}${seqStr}`;
}

// ---------- Health & Auth ----------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'live-security-invoice',
    storage: isPostgres ? 'postgres' : isVercel ? 'ephemeral-tmp' : 'sqlite',
    time: new Date().toISOString(),
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password, pin, quickDemo } = req.body || {};
  let user = null;
  if (quickDemo) {
    user = await queryGet('SELECT * FROM users LIMIT 1');
  } else if (pin) {
    user = await queryGet('SELECT * FROM users WHERE pin_code = ? LIMIT 1', [String(pin)]);
    if (!user) return res.status(401).json({ error: 'Invalid 4-digit PIN' });
  } else {
    user = await queryGet('SELECT * FROM users WHERE lower(email) = lower(?)', [
      String(email || ''),
    ]);
    if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
  }
  if (!user) return res.status(404).json({ error: 'No business account found' });
  const session = createSignedToken(user);
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

app.post('/api/auth/logout', requireAuth, (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/update-credentials', requireAuth, async (req, res) => {
  const { pin, newPassword, name } = req.body || {};
  if (pin !== undefined) {
    await queryRun('UPDATE users SET pin_code = ? WHERE id = ?', [String(pin), req.user.id]);
  }
  if (newPassword) {
    await queryRun('UPDATE users SET password_hash = ? WHERE id = ?', [
      hashPassword(String(newPassword)),
      req.user.id,
    ]);
  }
  if (name) {
    await queryRun('UPDATE users SET name = ? WHERE id = ?', [String(name), req.user.id]);
  }
  res.json({ ok: true });
});

// ---------- Bootstrap ----------
app.get('/api/bootstrap', requireAuth, async (req, res) => {
  const businessProfile = await queryGet('SELECT * FROM business_profile LIMIT 1');
  const customers = await queryAll('SELECT * FROM customers ORDER BY updated_at DESC');
  const products = await queryAll('SELECT * FROM products ORDER BY updated_at DESC');
  const invoiceRows = await queryAll(
    'SELECT * FROM invoices ORDER BY invoice_date DESC, created_at DESC'
  );
  const invoices = await Promise.all(invoiceRows.map((r) => mapInvoiceRow(r)));
  const templates = await queryAll(
    'SELECT * FROM word_templates ORDER BY is_default DESC, updated_at DESC'
  );
  const numbering = await queryGet('SELECT * FROM invoice_numbering LIMIT 1');

  res.json({
    user: req.user,
    businessProfile,
    customers,
    products,
    invoices,
    templates: templates.map((t) => ({
      ...t,
      is_default: Boolean(t.is_default),
      config: JSON.parse(t.config_json || '{}'),
    })),
    numbering: numbering
      ? {
          ...numbering,
          include_year: Boolean(numbering.include_year),
          previewNext: formatNextInvoiceNumber(numbering),
        }
      : null,
  });
});

// ---------- Business Profile ----------
app.put('/api/business-profile', requireAuth, async (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const existing = await queryGet('SELECT id FROM business_profile LIMIT 1');
  const id = existing?.id || 'default-profile';

  await queryRun(
    `UPDATE business_profile SET
      business_name = ?, address = ?, mobile = ?, email = ?, signature_name = ?,
      gstin = ?, pan = ?, state = ?, bank_details = ?, upi_id = ?,
      logo_data_url = ?, signature_data_url = ?,
      default_payment_terms = ?, default_warranty_terms = ?, updated_at = ?
    WHERE id = ?`,
    [
      b.business_name ?? 'Live Security System',
      b.address ?? '',
      b.mobile ?? '',
      b.email ?? '',
      b.signature_name ?? 'Mitesh',
      b.gstin ?? '',
      b.pan ?? '',
      b.state ?? 'Gujarat',
      b.bank_details ?? '',
      b.upi_id ?? '',
      b.logo_data_url ?? '',
      b.signature_data_url ?? '',
      b.default_payment_terms ?? '',
      b.default_warranty_terms ?? '',
      now,
      id,
    ]
  );

  res.json(await queryGet('SELECT * FROM business_profile WHERE id = ?', [id]));
});

// ---------- Customers ----------
app.post('/api/customers', requireAuth, async (req, res) => {
  const c = req.body || {};
  if (!String(c.company_name || '').trim()) {
    return res.status(400).json({ error: 'Company name is required' });
  }
  const id = c.id || uid();
  const now = new Date().toISOString();
  await queryRun(
    `INSERT INTO customers (id, company_name, contact_person, mobile, email, address, gstin, state, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      String(c.company_name).trim(),
      c.contact_person ?? '',
      c.mobile ?? '',
      c.email ?? '',
      c.address ?? '',
      c.gstin ?? '',
      c.state ?? 'Gujarat',
      c.notes ?? '',
      now,
      now,
    ]
  );
  res.status(201).json(await queryGet('SELECT * FROM customers WHERE id = ?', [id]));
});

app.put('/api/customers/:id', requireAuth, async (req, res) => {
  const c = req.body || {};
  const now = new Date().toISOString();
  await queryRun(
    `UPDATE customers SET
      company_name = ?, contact_person = ?, mobile = ?, email = ?,
      address = ?, gstin = ?, state = ?, notes = ?, updated_at = ?
    WHERE id = ?`,
    [
      String(c.company_name || '').trim(),
      c.contact_person ?? '',
      c.mobile ?? '',
      c.email ?? '',
      c.address ?? '',
      c.gstin ?? '',
      c.state ?? 'Gujarat',
      c.notes ?? '',
      now,
      req.params.id,
    ]
  );
  const updated = await queryGet('SELECT * FROM customers WHERE id = ?', [req.params.id]);
  if (!updated) return res.status(404).json({ error: 'Customer not found' });
  res.json(updated);
});

app.delete('/api/customers/:id', requireAuth, async (req, res) => {
  await queryRun('DELETE FROM customers WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

// ---------- Products ----------
app.post('/api/products', requireAuth, async (req, res) => {
  const p = req.body || {};
  if (!String(p.name || '').trim()) {
    return res.status(400).json({ error: 'Product name is required' });
  }
  const id = p.id || uid();
  const now = new Date().toISOString();
  await queryRun(
    `INSERT INTO products (id, name, description, default_rate, gst_rate, tax_treatment, unit, sku, category, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      String(p.name).trim(),
      p.description ?? '',
      Number(p.default_rate || 0),
      Number(p.gst_rate || 0),
      p.tax_treatment ?? 'non_gst',
      p.unit ?? 'PCS',
      p.sku ?? '',
      p.category ?? 'Security Equipment',
      now,
      now,
    ]
  );
  res.status(201).json(await queryGet('SELECT * FROM products WHERE id = ?', [id]));
});

app.put('/api/products/:id', requireAuth, async (req, res) => {
  const p = req.body || {};
  const now = new Date().toISOString();
  await queryRun(
    `UPDATE products SET
      name = ?, description = ?, default_rate = ?, gst_rate = ?, tax_treatment = ?,
      unit = ?, sku = ?, category = ?, updated_at = ?
    WHERE id = ?`,
    [
      String(p.name || '').trim(),
      p.description ?? '',
      Number(p.default_rate || 0),
      Number(p.gst_rate || 0),
      p.tax_treatment ?? 'non_gst',
      p.unit ?? 'PCS',
      p.sku ?? '',
      p.category ?? 'Security Equipment',
      now,
      req.params.id,
    ]
  );
  const updated = await queryGet('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!updated) return res.status(404).json({ error: 'Product not found' });
  res.json(updated);
});

app.delete('/api/products/:id', requireAuth, async (req, res) => {
  await queryRun('DELETE FROM products WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

// ---------- Invoice Numbering ----------
app.put('/api/numbering', requireAuth, async (req, res) => {
  const n = req.body || {};
  const now = new Date().toISOString();
  await queryRun(
    `UPDATE invoice_numbering SET
      prefix = ?, include_year = ?, separator = ?, next_seq = ?, pad_length = ?, updated_at = ?
    WHERE id = 'default-numbering'`,
    [
      String(n.prefix ?? 'LS').trim() || 'LS',
      n.include_year ? 1 : 0,
      n.separator ?? '-',
      Math.max(1, Number(n.next_seq || 1)),
      Math.min(6, Math.max(2, Number(n.pad_length || 3))),
      now,
    ]
  );
  const updated = await queryGet('SELECT * FROM invoice_numbering LIMIT 1');
  res.json({
    ...updated,
    include_year: Boolean(updated.include_year),
    previewNext: formatNextInvoiceNumber(updated),
  });
});

// ---------- Invoices ----------
app.post('/api/invoices', requireAuth, async (req, res) => {
  const body = req.body || {};
  const invoiceNumber = String(body.invoice_number || '').trim();
  if (!invoiceNumber) {
    return res.status(400).json({ error: 'Invoice number is required' });
  }
  const dup = await queryGet(
    'SELECT id FROM invoices WHERE lower(invoice_number) = lower(?) AND id != ?',
    [invoiceNumber, body.id || '']
  );
  if (dup) {
    return res.status(409).json({ error: `Invoice number "${invoiceNumber}" already exists.` });
  }

  const id = body.id || uid();
  const now = new Date().toISOString();
  const items = Array.isArray(body.items) ? body.items : [];
  const totalAmount = Number(body.total_amount || 0);
  const existingInv = await queryGet('SELECT id, paid_amount FROM invoices WHERE id = ?', [id]);

  try {
    const result = await withTransaction(async (client) => {
      if (existingInv) {
        await queryRun(
          `UPDATE invoices SET
            invoice_number = ?, invoice_date = ?, customer_id = ?,
            customer_company_name = ?, customer_contact_person = ?, customer_mobile = ?, customer_email = ?,
            customer_address = ?, customer_gstin = ?, customer_state = ?,
            lr_no = ?, transport_name = ?, eway_bill_no = ?, eway_bill_valid_upto = ?,
            pricing_mode = ?, tax_mode = ?, discount_type = ?, discount_value = ?,
            additional_charges = ?, additional_charges_label = ?, round_off = ?, auto_round_off = ?,
            subtotal = ?, discount_amount = ?, taxable_value = ?,
            cgst_amount = ?, sgst_amount = ?, igst_amount = ?, gst_total = ?,
            total_amount = ?, amount_in_words = ?,
            bank_details = ?, terms_json = ?, notes = ?, template_id = ?, updated_at = ?
          WHERE id = ?`,
          [
            invoiceNumber,
            body.invoice_date || now.slice(0, 10),
            body.customer_id || null,
            body.customer_company_name || '',
            body.customer_contact_person || '',
            body.customer_mobile || '',
            body.customer_email || '',
            body.customer_address || '',
            body.customer_gstin || '',
            body.customer_state || '',
            body.lr_no || '',
            body.transport_name || '',
            body.eway_bill_no || '',
            body.eway_bill_valid_upto || '',
            body.pricing_mode || 'exclusive',
            body.tax_mode || 'none',
            body.discount_type || 'fixed',
            Number(body.discount_value || 0),
            Number(body.additional_charges || 0),
            body.additional_charges_label || 'Additional Charges',
            Number(body.round_off || 0),
            body.auto_round_off ? 1 : 0,
            Number(body.subtotal || 0),
            Number(body.discount_amount || 0),
            Number(body.taxable_value || 0),
            Number(body.cgst_amount || 0),
            Number(body.sgst_amount || 0),
            Number(body.igst_amount || 0),
            Number(body.gst_total || 0),
            totalAmount,
            body.amount_in_words || '',
            body.bank_details || '',
            JSON.stringify(body.terms || []),
            body.notes || '',
            body.template_id || 'default-template',
            now,
            id,
          ],
          client
        );
        await queryRun('DELETE FROM invoice_items WHERE invoice_id = ?', [id], client);
      } else {
        await queryRun(
          `INSERT INTO invoices (
            id, invoice_number, invoice_date, customer_id,
            customer_company_name, customer_contact_person, customer_mobile, customer_email,
            customer_address, customer_gstin, customer_state,
            lr_no, transport_name, eway_bill_no, eway_bill_valid_upto,
            pricing_mode, tax_mode, discount_type, discount_value,
            additional_charges, additional_charges_label, round_off, auto_round_off,
            subtotal, discount_amount, taxable_value,
            cgst_amount, sgst_amount, igst_amount, gst_total,
            total_amount, amount_in_words, paid_amount, outstanding_amount, payment_status,
            bank_details, terms_json, notes, template_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            invoiceNumber,
            body.invoice_date || now.slice(0, 10),
            body.customer_id || null,
            body.customer_company_name || '',
            body.customer_contact_person || '',
            body.customer_mobile || '',
            body.customer_email || '',
            body.customer_address || '',
            body.customer_gstin || '',
            body.customer_state || '',
            body.lr_no || '',
            body.transport_name || '',
            body.eway_bill_no || '',
            body.eway_bill_valid_upto || '',
            body.pricing_mode || 'exclusive',
            body.tax_mode || 'none',
            body.discount_type || 'fixed',
            Number(body.discount_value || 0),
            Number(body.additional_charges || 0),
            body.additional_charges_label || 'Additional Charges',
            Number(body.round_off || 0),
            body.auto_round_off ? 1 : 0,
            Number(body.subtotal || 0),
            Number(body.discount_amount || 0),
            Number(body.taxable_value || 0),
            Number(body.cgst_amount || 0),
            Number(body.sgst_amount || 0),
            Number(body.igst_amount || 0),
            Number(body.gst_total || 0),
            totalAmount,
            body.amount_in_words || '',
            0,
            totalAmount,
            totalAmount === 0 ? 'Paid' : 'Unpaid',
            body.bank_details || '',
            JSON.stringify(body.terms || []),
            body.notes || '',
            body.template_id || 'default-template',
            now,
            now,
          ],
          client
        );

        const numRow = await queryGet('SELECT * FROM invoice_numbering LIMIT 1', [], client);
        if (numRow && formatNextInvoiceNumber(numRow) === invoiceNumber) {
          await queryRun(
            'UPDATE invoice_numbering SET next_seq = next_seq + 1, updated_at = ? WHERE id = ?',
            [now, numRow.id],
            client
          );
        }
      }

      const itemSql = `INSERT INTO invoice_items (
        id, invoice_id, sort_order, product_id, description,
        quantity, unit, rate, gst_rate, tax_treatment,
        taxable_amount, gst_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        await queryRun(
          itemSql,
          [
            item.id || uid(),
            id,
            idx + 1,
            item.product_id || null,
            item.description || '',
            Number(item.quantity ?? 1),
            item.unit ?? '',
            Number(item.rate ?? 0),
            Number(item.gst_rate ?? 0),
            item.tax_treatment ?? 'non_gst',
            Number(item.taxable_amount ?? 0),
            Number(item.gst_amount ?? 0),
            Number(item.line_total ?? 0),
          ],
          client
        );
      }

      const updated = await recalculateInvoicePayments(id, client);
      const numRow = await queryGet('SELECT * FROM invoice_numbering LIMIT 1', [], client);
      return {
        invoice: updated,
        numbering: numRow
          ? {
              ...numRow,
              include_year: Boolean(numRow.include_year),
              previewNext: formatNextInvoiceNumber(numRow),
            }
          : null,
      };
    });

    res.status(existingInv ? 200 : 201).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to save invoice' });
  }
});

app.delete('/api/invoices/:id', requireAuth, async (req, res) => {
  await queryRun('DELETE FROM invoices WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

// ---------- Payments ----------
app.post('/api/invoices/:id/payments', requireAuth, async (req, res) => {
  const { amount, payment_date, payment_method, transaction_ref, notes } = req.body || {};
  const amt = Number(amount || 0);
  if (!(amt > 0)) {
    return res.status(400).json({ error: 'Payment amount must be greater than zero' });
  }
  const inv = await queryGet('SELECT id FROM invoices WHERE id = ?', [req.params.id]);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });

  await queryRun(
    `INSERT INTO payments (id, invoice_id, amount, payment_date, payment_method, transaction_ref, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uid(),
      req.params.id,
      amt,
      payment_date || new Date().toISOString().slice(0, 10),
      payment_method || 'UPI',
      transaction_ref || '',
      notes || '',
      new Date().toISOString(),
    ]
  );

  res.status(201).json(await recalculateInvoicePayments(req.params.id));
});

app.delete('/api/payments/:paymentId', requireAuth, async (req, res) => {
  const pay = await queryGet('SELECT invoice_id FROM payments WHERE id = ?', [req.params.paymentId]);
  if (!pay) return res.status(404).json({ error: 'Payment not found' });
  await queryRun('DELETE FROM payments WHERE id = ?', [req.params.paymentId]);
  res.json(await recalculateInvoicePayments(pay.invoice_id));
});

// ---------- Word Templates ----------
app.put('/api/templates/:id', requireAuth, async (req, res) => {
  const { name, docx_base64, config } = req.body || {};
  const now = new Date().toISOString();
  const existing = await queryGet('SELECT * FROM word_templates WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'Template not found' });

  await queryRun(
    'UPDATE word_templates SET name = ?, docx_base64 = ?, config_json = ?, updated_at = ? WHERE id = ?',
    [
      name || existing.name,
      docx_base64 || existing.docx_base64,
      JSON.stringify(config || JSON.parse(existing.config_json || '{}')),
      now,
      req.params.id,
    ]
  );
  const updated = await queryGet('SELECT * FROM word_templates WHERE id = ?', [req.params.id]);
  res.json({
    ...updated,
    is_default: Boolean(updated.is_default),
    config: JSON.parse(updated.config_json || '{}'),
  });
});

app.post('/api/templates/reset', requireAuth, async (_req, res) => {
  const docxBase64 = getDefaultDocxBase64();
  const now = new Date().toISOString();
  const existing = await queryGet('SELECT * FROM word_templates WHERE id = ?', ['default-template']);
  if (existing) {
    await queryRun('UPDATE word_templates SET docx_base64 = ?, updated_at = ? WHERE id = ?', [
      docxBase64,
      now,
      'default-template',
    ]);
  }
  const updated = await queryGet('SELECT * FROM word_templates WHERE id = ?', ['default-template']);
  res.json({
    ...updated,
    is_default: Boolean(updated.is_default),
    config: JSON.parse(updated.config_json || '{}'),
  });
});

// ---------- Backup & Restore ----------
app.get('/api/backup', requireAuth, async (_req, res) => {
  res.json({
    version: 1,
    exportedAt: new Date().toISOString(),
    businessProfile: await queryGet('SELECT * FROM business_profile LIMIT 1'),
    customers: await queryAll('SELECT * FROM customers'),
    products: await queryAll('SELECT * FROM products'),
    invoices: await queryAll('SELECT * FROM invoices'),
    invoiceItems: await queryAll('SELECT * FROM invoice_items'),
    payments: await queryAll('SELECT * FROM payments'),
    wordTemplates: await queryAll('SELECT * FROM word_templates'),
    invoiceNumbering: await queryAll('SELECT * FROM invoice_numbering'),
  });
});

app.post('/api/restore', requireAuth, async (req, res) => {
  const data = req.body || {};
  if (!data || typeof data !== 'object' || !Array.isArray(data.invoices)) {
    return res.status(400).json({ error: 'Invalid backup file format' });
  }
  try {
    await withTransaction(async (client) => {
      await queryRun('DELETE FROM payments', [], client);
      await queryRun('DELETE FROM invoice_items', [], client);
      await queryRun('DELETE FROM invoices', [], client);
      await queryRun('DELETE FROM products', [], client);
      await queryRun('DELETE FROM customers', [], client);
      await queryRun('DELETE FROM word_templates', [], client);
      await queryRun('DELETE FROM invoice_numbering', [], client);
      await queryRun('DELETE FROM business_profile', [], client);

      if (data.businessProfile) {
        const b = data.businessProfile;
        await queryRun(
          `INSERT INTO business_profile (
            id, business_name, address, mobile, email, signature_name,
            gstin, pan, state, bank_details, upi_id, logo_data_url, signature_data_url,
            default_payment_terms, default_warranty_terms, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            b.id || 'default-profile',
            b.business_name || 'Live Security System',
            b.address || '',
            b.mobile || '',
            b.email || '',
            b.signature_name || 'Mitesh',
            b.gstin || '',
            b.pan || '',
            b.state || 'Gujarat',
            b.bank_details || '',
            b.upi_id || '',
            b.logo_data_url || '',
            b.signature_data_url || '',
            b.default_payment_terms || '',
            b.default_warranty_terms || '',
            b.updated_at || new Date().toISOString(),
          ],
          client
        );
      }

      for (const c of data.customers || []) {
        await queryRun(
          `INSERT INTO customers (id, company_name, contact_person, mobile, email, address, gstin, state, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.id, c.company_name, c.contact_person || '', c.mobile || '', c.email || '',
            c.address || '', c.gstin || '', c.state || '', c.notes || '', c.created_at, c.updated_at,
          ],
          client
        );
      }

      for (const p of data.products || []) {
        await queryRun(
          `INSERT INTO products (id, name, description, default_rate, gst_rate, tax_treatment, unit, sku, category, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            p.id, p.name, p.description || '', Number(p.default_rate || 0), Number(p.gst_rate || 0),
            p.tax_treatment || 'non_gst', p.unit || 'PCS', p.sku || '', p.category || '', p.created_at, p.updated_at,
          ],
          client
        );
      }

      for (const t of data.wordTemplates || []) {
        await queryRun(
          `INSERT INTO word_templates (id, name, is_default, docx_base64, config_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [t.id, t.name, t.is_default ? 1 : 0, t.docx_base64, t.config_json || '{}', t.updated_at],
          client
        );
      }

      for (const n of data.invoiceNumbering || []) {
        await queryRun(
          `INSERT INTO invoice_numbering (id, prefix, include_year, separator, next_seq, pad_length, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [n.id, n.prefix, n.include_year ? 1 : 0, n.separator || '-', n.next_seq, n.pad_length, n.updated_at],
          client
        );
      }

      for (const inv of data.invoices || []) {
        await queryRun(
          `INSERT INTO invoices (
            id, invoice_number, invoice_date, customer_id,
            customer_company_name, customer_contact_person, customer_mobile, customer_email,
            customer_address, customer_gstin, customer_state,
            lr_no, transport_name, eway_bill_no, eway_bill_valid_upto,
            pricing_mode, tax_mode, discount_type, discount_value,
            additional_charges, additional_charges_label, round_off, auto_round_off,
            subtotal, discount_amount, taxable_value,
            cgst_amount, sgst_amount, igst_amount, gst_total,
            total_amount, amount_in_words, paid_amount, outstanding_amount, payment_status,
            bank_details, terms_json, notes, template_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            inv.id, inv.invoice_number, inv.invoice_date, inv.customer_id,
            inv.customer_company_name, inv.customer_contact_person || '', inv.customer_mobile || '', inv.customer_email || '',
            inv.customer_address || '', inv.customer_gstin || '', inv.customer_state || '',
            inv.lr_no || '', inv.transport_name || '', inv.eway_bill_no || '', inv.eway_bill_valid_upto || '',
            inv.pricing_mode || 'exclusive', inv.tax_mode || 'none', inv.discount_type || 'fixed', Number(inv.discount_value || 0),
            Number(inv.additional_charges || 0), inv.additional_charges_label || '', Number(inv.round_off || 0), inv.auto_round_off ? 1 : 0,
            Number(inv.subtotal || 0), Number(inv.discount_amount || 0), Number(inv.taxable_value || 0),
            Number(inv.cgst_amount || 0), Number(inv.sgst_amount || 0), Number(inv.igst_amount || 0), Number(inv.gst_total || 0),
            Number(inv.total_amount || 0), inv.amount_in_words || '', Number(inv.paid_amount || 0), Number(inv.outstanding_amount || 0), inv.payment_status || 'Unpaid',
            inv.bank_details || '', inv.terms_json || '[]', inv.notes || '', inv.template_id, inv.created_at, inv.updated_at,
          ],
          client
        );
      }

      for (const it of data.invoiceItems || []) {
        await queryRun(
          `INSERT INTO invoice_items (
            id, invoice_id, sort_order, product_id, description,
            quantity, unit, rate, gst_rate, tax_treatment,
            taxable_amount, gst_amount, line_total
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            it.id, it.invoice_id, it.sort_order, it.product_id, it.description,
            Number(it.quantity), it.unit || '', Number(it.rate), Number(it.gst_rate), it.tax_treatment || 'non_gst',
            Number(it.taxable_amount), Number(it.gst_amount), Number(it.line_total),
          ],
          client
        );
      }

      for (const pay of data.payments || []) {
        await queryRun(
          `INSERT INTO payments (id, invoice_id, amount, payment_date, payment_method, transaction_ref, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [pay.id, pay.invoice_id, Number(pay.amount), pay.payment_date, pay.payment_method, pay.transaction_ref || '', pay.notes || '', pay.created_at],
          client
        );
      }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Restore failed' });
  }
});

// Serve built frontend in standalone Node mode (not Vercel)
if (!isVercel) {
  const distDir = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  ensureDatabaseReady().then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Live Security System Billing API listening on http://localhost:${PORT}`);
    });
  });
}

export default app;
