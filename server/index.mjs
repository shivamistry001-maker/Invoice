import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase, uid, hashPassword, verifyPassword } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

initDatabase();

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const session = db
    .prepare(
      'SELECT s.token, s.user_id, s.expires_at, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
    )
    .get(token);

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
  req.user = { id: session.user_id, email: session.email, name: session.name };
  req.token = token;
  next();
}

function mapInvoiceRow(row) {
  if (!row) return null;
  const items = db
    .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC')
    .all(row.id);
  const payments = db
    .prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date DESC, created_at DESC')
    .all(row.id);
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

function recalculateInvoicePayments(invoiceId) {
  const inv = db.prepare('SELECT id, total_amount FROM invoices WHERE id = ?').get(invoiceId);
  if (!inv) return null;
  const row = db
    .prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE invoice_id = ?')
    .get(invoiceId);
  const paid = Math.round((Number(row?.paid || 0) + Number.EPSILON) * 100) / 100;
  const total = Math.round((Number(inv.total_amount || 0) + Number.EPSILON) * 100) / 100;
  const outstanding = Math.max(0, Math.round((total - paid + Number.EPSILON) * 100) / 100);
  let status = 'Unpaid';
  if (paid >= total && total > 0) status = 'Paid';
  else if (paid > 0 && paid < total) status = 'Partially Paid';
  else if (total === 0 && paid === 0) status = 'Paid';

  db.prepare(
    'UPDATE invoices SET paid_amount = ?, outstanding_amount = ?, payment_status = ?, updated_at = ? WHERE id = ?'
  ).run(paid, outstanding, status, new Date().toISOString(), invoiceId);

  return mapInvoiceRow(db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId));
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
  res.json({ ok: true, service: 'live-security-invoice', time: new Date().toISOString() });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password, pin, quickDemo } = req.body || {};
  let user = null;
  if (quickDemo) {
    user = db.prepare('SELECT * FROM users LIMIT 1').get();
  } else if (pin) {
    user = db.prepare('SELECT * FROM users WHERE pin_code = ? LIMIT 1').get(String(pin));
    if (!user) return res.status(401).json({ error: 'Invalid 4-digit PIN' });
  } else {
    user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(String(email || ''));
    if (!user || !verifyPassword(String(password || ''), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
  }
  if (!user) return res.status(404).json({ error: 'No business account found' });
  const session = createSession(user.id);
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: { id: user.id, email: user.email, name: user.name },
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
  res.json({ ok: true });
});

app.post('/api/auth/update-credentials', requireAuth, (req, res) => {
  const { pin, newPassword, name } = req.body || {};
  if (pin !== undefined) {
    db.prepare('UPDATE users SET pin_code = ? WHERE id = ?').run(String(pin), req.user.id);
  }
  if (newPassword) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(String(newPassword)),
      req.user.id
    );
  }
  if (name) {
    db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name), req.user.id);
  }
  res.json({ ok: true });
});

// ---------- Bootstrap ----------
app.get('/api/bootstrap', requireAuth, (req, res) => {
  const businessProfile = db.prepare('SELECT * FROM business_profile LIMIT 1').get();
  const customers = db.prepare('SELECT * FROM customers ORDER BY updated_at DESC').all();
  const products = db.prepare('SELECT * FROM products ORDER BY updated_at DESC').all();
  const invoiceRows = db
    .prepare('SELECT * FROM invoices ORDER BY invoice_date DESC, created_at DESC')
    .all();
  const invoices = invoiceRows.map(mapInvoiceRow);
  const templates = db.prepare('SELECT * FROM word_templates ORDER BY is_default DESC, updated_at DESC').all();
  const numbering = db.prepare('SELECT * FROM invoice_numbering LIMIT 1').get();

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
app.put('/api/business-profile', requireAuth, (req, res) => {
  const b = req.body || {};
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT id FROM business_profile LIMIT 1').get();
  const id = existing?.id || 'default-profile';

  db.prepare(`
    UPDATE business_profile SET
      business_name = ?, address = ?, mobile = ?, email = ?, signature_name = ?,
      gstin = ?, pan = ?, state = ?, bank_details = ?, upi_id = ?,
      logo_data_url = ?, signature_data_url = ?,
      default_payment_terms = ?, default_warranty_terms = ?, updated_at = ?
    WHERE id = ?
  `).run(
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
    id
  );

  res.json(db.prepare('SELECT * FROM business_profile WHERE id = ?').get(id));
});

// ---------- Customers ----------
app.post('/api/customers', requireAuth, (req, res) => {
  const c = req.body || {};
  if (!String(c.company_name || '').trim()) {
    return res.status(400).json({ error: 'Company name is required' });
  }
  const id = c.id || uid();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO customers (id, company_name, contact_person, mobile, email, address, gstin, state, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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
    now
  );
  res.status(201).json(db.prepare('SELECT * FROM customers WHERE id = ?').get(id));
});

app.put('/api/customers/:id', requireAuth, (req, res) => {
  const c = req.body || {};
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE customers SET
      company_name = ?, contact_person = ?, mobile = ?, email = ?,
      address = ?, gstin = ?, state = ?, notes = ?, updated_at = ?
    WHERE id = ?
  `).run(
    String(c.company_name || '').trim(),
    c.contact_person ?? '',
    c.mobile ?? '',
    c.email ?? '',
    c.address ?? '',
    c.gstin ?? '',
    c.state ?? 'Gujarat',
    c.notes ?? '',
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!updated) return res.status(404).json({ error: 'Customer not found' });
  res.json(updated);
});

app.delete('/api/customers/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- Products ----------
app.post('/api/products', requireAuth, (req, res) => {
  const p = req.body || {};
  if (!String(p.name || '').trim()) {
    return res.status(400).json({ error: 'Product name is required' });
  }
  const id = p.id || uid();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO products (id, name, description, default_rate, gst_rate, tax_treatment, unit, sku, category, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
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
    now
  );
  res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
});

app.put('/api/products/:id', requireAuth, (req, res) => {
  const p = req.body || {};
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE products SET
      name = ?, description = ?, default_rate = ?, gst_rate = ?, tax_treatment = ?,
      unit = ?, sku = ?, category = ?, updated_at = ?
    WHERE id = ?
  `).run(
    String(p.name || '').trim(),
    p.description ?? '',
    Number(p.default_rate || 0),
    Number(p.gst_rate || 0),
    p.tax_treatment ?? 'non_gst',
    p.unit ?? 'PCS',
    p.sku ?? '',
    p.category ?? 'Security Equipment',
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!updated) return res.status(404).json({ error: 'Product not found' });
  res.json(updated);
});

app.delete('/api/products/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- Invoice Numbering ----------
app.put('/api/numbering', requireAuth, (req, res) => {
  const n = req.body || {};
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE invoice_numbering SET
      prefix = ?, include_year = ?, separator = ?, next_seq = ?, pad_length = ?, updated_at = ?
    WHERE id = 'default-numbering'
  `).run(
    String(n.prefix ?? 'LS').trim() || 'LS',
    n.include_year ? 1 : 0,
    n.separator ?? '-',
    Math.max(1, Number(n.next_seq || 1)),
    Math.min(6, Math.max(2, Number(n.pad_length || 3))),
    now
  );
  const updated = db.prepare('SELECT * FROM invoice_numbering LIMIT 1').get();
  res.json({
    ...updated,
    include_year: Boolean(updated.include_year),
    previewNext: formatNextInvoiceNumber(updated),
  });
});

// ---------- Invoices ----------
app.post('/api/invoices', requireAuth, (req, res) => {
  const body = req.body || {};
  const invoiceNumber = String(body.invoice_number || '').trim();
  if (!invoiceNumber) {
    return res.status(400).json({ error: 'Invoice number is required' });
  }
  const dup = db
    .prepare('SELECT id FROM invoices WHERE lower(invoice_number) = lower(?) AND id != ?')
    .get(invoiceNumber, body.id || '');
  if (dup) {
    return res.status(409).json({ error: `Invoice number "${invoiceNumber}" already exists.` });
  }

  const id = body.id || uid();
  const now = new Date().toISOString();
  const items = Array.isArray(body.items) ? body.items : [];

  const totalAmount = Number(body.total_amount || 0);
  const existingInv = db.prepare('SELECT id, paid_amount FROM invoices WHERE id = ?').get(id);

  try {
    db.exec('BEGIN');

    if (existingInv) {
      db.prepare(`
        UPDATE invoices SET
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
        WHERE id = ?
      `).run(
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
        id
      );
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id);
    } else {
      db.prepare(`
        INSERT INTO invoices (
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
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
        now
      );

      // Increment auto-numbering if this invoice used the current auto number
      const numRow = db.prepare('SELECT * FROM invoice_numbering LIMIT 1').get();
      if (numRow && formatNextInvoiceNumber(numRow) === invoiceNumber) {
        db.prepare('UPDATE invoice_numbering SET next_seq = next_seq + 1, updated_at = ? WHERE id = ?').run(
          now,
          numRow.id
        );
      }
    }

    const insertItem = db.prepare(`
      INSERT INTO invoice_items (
        id, invoice_id, sort_order, product_id, description,
        quantity, unit, rate, gst_rate, tax_treatment,
        taxable_amount, gst_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    items.forEach((item, idx) => {
      insertItem.run(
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
        Number(item.line_total ?? 0)
      );
    });

    const updated = recalculateInvoicePayments(id);
    const numRow = db.prepare('SELECT * FROM invoice_numbering LIMIT 1').get();
    db.exec('COMMIT');

    res.status(existingInv ? 200 : 201).json({
      invoice: updated,
      numbering: numRow
        ? {
            ...numRow,
            include_year: Boolean(numRow.include_year),
            previewNext: formatNextInvoiceNumber(numRow),
          }
        : null,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message || 'Failed to save invoice' });
  }
});

app.delete('/api/invoices/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM invoices WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- Payments ----------
app.post('/api/invoices/:id/payments', requireAuth, (req, res) => {
  const { amount, payment_date, payment_method, transaction_ref, notes } = req.body || {};
  const amt = Number(amount || 0);
  if (!(amt > 0)) {
    return res.status(400).json({ error: 'Payment amount must be greater than zero' });
  }
  const inv = db.prepare('SELECT id FROM invoices WHERE id = ?').get(req.params.id);
  if (!inv) return res.status(404).json({ error: 'Invoice not found' });

  db.prepare(`
    INSERT INTO payments (id, invoice_id, amount, payment_date, payment_method, transaction_ref, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uid(),
    req.params.id,
    amt,
    payment_date || new Date().toISOString().slice(0, 10),
    payment_method || 'UPI',
    transaction_ref || '',
    notes || '',
    new Date().toISOString()
  );

  res.status(201).json(recalculateInvoicePayments(req.params.id));
});

app.delete('/api/payments/:paymentId', requireAuth, (req, res) => {
  const pay = db.prepare('SELECT invoice_id FROM payments WHERE id = ?').get(req.params.paymentId);
  if (!pay) return res.status(404).json({ error: 'Payment not found' });
  db.prepare('DELETE FROM payments WHERE id = ?').run(req.params.paymentId);
  res.json(recalculateInvoicePayments(pay.invoice_id));
});

// ---------- Word Templates ----------
app.put('/api/templates/:id', requireAuth, (req, res) => {
  const { name, docx_base64, config } = req.body || {};
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM word_templates WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Template not found' });

  db.prepare(`
    UPDATE word_templates SET name = ?, docx_base64 = ?, config_json = ?, updated_at = ? WHERE id = ?
  `).run(
    name || existing.name,
    docx_base64 || existing.docx_base64,
    JSON.stringify(config || JSON.parse(existing.config_json || '{}')),
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM word_templates WHERE id = ?').get(req.params.id);
  res.json({
    ...updated,
    is_default: Boolean(updated.is_default),
    config: JSON.parse(updated.config_json || '{}'),
  });
});

app.post('/api/templates/reset', requireAuth, (_req, res) => {
  const docxPath = path.join(__dirname, 'default-template.docx');
  const docxBase64 = fs.existsSync(docxPath) ? fs.readFileSync(docxPath).toString('base64') : '';
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM word_templates WHERE id = ?').get('default-template');
  if (existing) {
    db.prepare('UPDATE word_templates SET docx_base64 = ?, updated_at = ? WHERE id = ?').run(
      docxBase64,
      now,
      'default-template'
    );
  }
  const updated = db.prepare('SELECT * FROM word_templates WHERE id = ?').get('default-template');
  res.json({
    ...updated,
    is_default: Boolean(updated.is_default),
    config: JSON.parse(updated.config_json || '{}'),
  });
});

// ---------- Backup & Restore ----------
app.get('/api/backup', requireAuth, (_req, res) => {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    businessProfile: db.prepare('SELECT * FROM business_profile LIMIT 1').get(),
    customers: db.prepare('SELECT * FROM customers').all(),
    products: db.prepare('SELECT * FROM products').all(),
    invoices: db.prepare('SELECT * FROM invoices').all(),
    invoiceItems: db.prepare('SELECT * FROM invoice_items').all(),
    payments: db.prepare('SELECT * FROM payments').all(),
    wordTemplates: db.prepare('SELECT * FROM word_templates').all(),
    invoiceNumbering: db.prepare('SELECT * FROM invoice_numbering').all(),
  };
  res.json(backup);
});

app.post('/api/restore', requireAuth, (req, res) => {
  const data = req.body || {};
  if (!data || typeof data !== 'object' || !Array.isArray(data.invoices)) {
    return res.status(400).json({ error: 'Invalid backup file format' });
  }
  try {
    db.exec('BEGIN');
    db.exec(`
      DELETE FROM payments;
      DELETE FROM invoice_items;
      DELETE FROM invoices;
      DELETE FROM products;
      DELETE FROM customers;
      DELETE FROM word_templates;
      DELETE FROM invoice_numbering;
      DELETE FROM business_profile;
    `);

    if (data.businessProfile) {
      const b = data.businessProfile;
      db.prepare(`
        INSERT INTO business_profile (
          id, business_name, address, mobile, email, signature_name,
          gstin, pan, state, bank_details, upi_id, logo_data_url, signature_data_url,
          default_payment_terms, default_warranty_terms, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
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
        b.updated_at || new Date().toISOString()
      );
    }

    for (const c of data.customers || []) {
      db.prepare(`
        INSERT INTO customers (id, company_name, contact_person, mobile, email, address, gstin, state, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        c.id, c.company_name, c.contact_person || '', c.mobile || '', c.email || '',
        c.address || '', c.gstin || '', c.state || '', c.notes || '', c.created_at, c.updated_at
      );
    }

    for (const p of data.products || []) {
      db.prepare(`
        INSERT INTO products (id, name, description, default_rate, gst_rate, tax_treatment, unit, sku, category, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        p.id, p.name, p.description || '', Number(p.default_rate || 0), Number(p.gst_rate || 0),
        p.tax_treatment || 'non_gst', p.unit || 'PCS', p.sku || '', p.category || '', p.created_at, p.updated_at
      );
    }

    for (const t of data.wordTemplates || []) {
      db.prepare(`
        INSERT INTO word_templates (id, name, is_default, docx_base64, config_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(t.id, t.name, t.is_default ? 1 : 0, t.docx_base64, t.config_json || '{}', t.updated_at);
    }

    for (const n of data.invoiceNumbering || []) {
      db.prepare(`
        INSERT INTO invoice_numbering (id, prefix, include_year, separator, next_seq, pad_length, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(n.id, n.prefix, n.include_year ? 1 : 0, n.separator || '-', n.next_seq, n.pad_length, n.updated_at);
    }

    for (const inv of data.invoices || []) {
      db.prepare(`
        INSERT INTO invoices (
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
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        inv.id, inv.invoice_number, inv.invoice_date, inv.customer_id,
        inv.customer_company_name, inv.customer_contact_person || '', inv.customer_mobile || '', inv.customer_email || '',
        inv.customer_address || '', inv.customer_gstin || '', inv.customer_state || '',
        inv.lr_no || '', inv.transport_name || '', inv.eway_bill_no || '', inv.eway_bill_valid_upto || '',
        inv.pricing_mode || 'exclusive', inv.tax_mode || 'none', inv.discount_type || 'fixed', Number(inv.discount_value || 0),
        Number(inv.additional_charges || 0), inv.additional_charges_label || '', Number(inv.round_off || 0), inv.auto_round_off ? 1 : 0,
        Number(inv.subtotal || 0), Number(inv.discount_amount || 0), Number(inv.taxable_value || 0),
        Number(inv.cgst_amount || 0), Number(inv.sgst_amount || 0), Number(inv.igst_amount || 0), Number(inv.gst_total || 0),
        Number(inv.total_amount || 0), inv.amount_in_words || '', Number(inv.paid_amount || 0), Number(inv.outstanding_amount || 0), inv.payment_status || 'Unpaid',
        inv.bank_details || '', inv.terms_json || '[]', inv.notes || '', inv.template_id, inv.created_at, inv.updated_at
      );
    }

    for (const it of data.invoiceItems || []) {
      db.prepare(`
        INSERT INTO invoice_items (
          id, invoice_id, sort_order, product_id, description,
          quantity, unit, rate, gst_rate, tax_treatment,
          taxable_amount, gst_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        it.id, it.invoice_id, it.sort_order, it.product_id, it.description,
        Number(it.quantity), it.unit || '', Number(it.rate), Number(it.gst_rate), it.tax_treatment || 'non_gst',
        Number(it.taxable_amount), Number(it.gst_amount), Number(it.line_total)
      );
    }

    for (const pay of data.payments || []) {
      db.prepare(`
        INSERT INTO payments (id, invoice_id, amount, payment_date, payment_method, transaction_ref, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(pay.id, pay.invoice_id, Number(pay.amount), pay.payment_date, pay.payment_method, pay.transaction_ref || '', pay.notes || '', pay.created_at);
    }

    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: err.message || 'Restore failed' });
  }
});

// Serve built frontend in production
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Live Security System Billing API listening on http://localhost:${PORT}`);
});
