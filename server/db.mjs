import pg from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PG_URL = process.env.POSTGRES_URL || process.env.DATABASE_URL || '';
export const isPostgres = Boolean(PG_URL);
export const isVercel = Boolean(process.env.VERCEL);

let sqliteDb = null;
let pgPool = null;
let initPromise = null;

async function getSqliteDb() {
  if (sqliteDb) return sqliteDb;
  const { DatabaseSync } = await import('node:sqlite');
  const dataDir =
    process.env.DATA_DIR ||
    (isVercel ? path.join('/tmp', 'live-security-data') : path.join(__dirname, 'data'));
  fs.mkdirSync(dataDir, { recursive: true });
  sqliteDb = new DatabaseSync(path.join(dataDir, 'billing.sqlite'));
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
  return sqliteDb;
}

function getPgPool() {
  if (pgPool) return pgPool;
  pgPool = new pg.Pool({
    connectionString: PG_URL,
    ssl: PG_URL.includes('localhost') ? false : { rejectUnauthorized: false },
    max: 5,
  });
  return pgPool;
}

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export async function queryAll(sql, params = [], client = null) {
  if (isPostgres) {
    const runner = client || getPgPool();
    const res = await runner.query(toPgSql(sql), params);
    return res.rows;
  }
  const db = await getSqliteDb();
  return db.prepare(sql).all(...params);
}

export async function queryGet(sql, params = [], client = null) {
  const rows = await queryAll(sql, params, client);
  return rows[0] || undefined;
}

export async function queryRun(sql, params = [], client = null) {
  if (isPostgres) {
    const runner = client || getPgPool();
    return await runner.query(toPgSql(sql), params);
  }
  const db = await getSqliteDb();
  return db.prepare(sql).run(...params);
}

export async function execSql(sql, client = null) {
  if (isPostgres) {
    const runner = client || getPgPool();
    return await runner.query(sql);
  }
  const db = await getSqliteDb();
  return db.exec(sql);
}

export async function withTransaction(fn) {
  if (isPostgres) {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  const db = await getSqliteDb();
  try {
    db.exec('BEGIN');
    const result = await fn(null);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function uid() {
  return crypto.randomUUID();
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, original] = String(stored).split(':');
  if (!salt || !original) return false;
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(original, 'hex'));
}

export function ensureDatabaseReady() {
  if (!initPromise) {
    initPromise = initDatabaseInternal().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function initDatabaseInternal() {
  const schemaStatements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      pin_code TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS business_profile (
      id TEXT PRIMARY KEY,
      business_name TEXT NOT NULL,
      address TEXT NOT NULL,
      mobile TEXT NOT NULL,
      email TEXT NOT NULL,
      signature_name TEXT NOT NULL,
      gstin TEXT DEFAULT '',
      pan TEXT DEFAULT '',
      state TEXT DEFAULT 'Gujarat',
      bank_details TEXT DEFAULT '',
      upi_id TEXT DEFAULT '',
      logo_data_url TEXT DEFAULT '',
      signature_data_url TEXT DEFAULT '',
      default_payment_terms TEXT NOT NULL,
      default_warranty_terms TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      contact_person TEXT DEFAULT '',
      mobile TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      gstin TEXT DEFAULT '',
      state TEXT DEFAULT 'Gujarat',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      default_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      tax_treatment TEXT NOT NULL DEFAULT 'non_gst',
      unit TEXT DEFAULT 'PCS',
      sku TEXT DEFAULT '',
      category TEXT DEFAULT 'Security Equipment',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS word_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      docx_base64 TEXT NOT NULL,
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS invoice_numbering (
      id TEXT PRIMARY KEY,
      prefix TEXT NOT NULL DEFAULT 'LS',
      include_year INTEGER NOT NULL DEFAULT 1,
      separator TEXT NOT NULL DEFAULT '-',
      next_seq INTEGER NOT NULL DEFAULT 1,
      pad_length INTEGER NOT NULL DEFAULT 3,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      invoice_date TEXT NOT NULL,
      customer_id TEXT,
      customer_company_name TEXT NOT NULL,
      customer_contact_person TEXT DEFAULT '',
      customer_mobile TEXT DEFAULT '',
      customer_email TEXT DEFAULT '',
      customer_address TEXT DEFAULT '',
      customer_gstin TEXT DEFAULT '',
      customer_state TEXT DEFAULT '',
      lr_no TEXT DEFAULT '',
      transport_name TEXT DEFAULT '',
      eway_bill_no TEXT DEFAULT '',
      eway_bill_valid_upto TEXT DEFAULT '',
      pricing_mode TEXT NOT NULL DEFAULT 'exclusive',
      tax_mode TEXT NOT NULL DEFAULT 'none',
      discount_type TEXT NOT NULL DEFAULT 'fixed',
      discount_value DOUBLE PRECISION NOT NULL DEFAULT 0,
      additional_charges DOUBLE PRECISION NOT NULL DEFAULT 0,
      additional_charges_label TEXT DEFAULT 'Additional Charges',
      round_off DOUBLE PRECISION NOT NULL DEFAULT 0,
      auto_round_off INTEGER NOT NULL DEFAULT 1,
      subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
      discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      taxable_value DOUBLE PRECISION NOT NULL DEFAULT 0,
      cgst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      sgst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      igst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      gst_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      amount_in_words TEXT DEFAULT '',
      paid_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      outstanding_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'Unpaid',
      bank_details TEXT DEFAULT '',
      terms_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT DEFAULT '',
      template_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
      FOREIGN KEY (template_id) REFERENCES word_templates(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      product_id TEXT,
      description TEXT NOT NULL,
      quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
      unit TEXT DEFAULT '',
      rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      gst_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
      tax_treatment TEXT NOT NULL DEFAULT 'non_gst',
      taxable_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      line_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      amount DOUBLE PRECISION NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'UPI',
      transaction_ref TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    )`,
  ];

  for (const stmt of schemaStatements) {
    await execSql(stmt);
  }

  await seedInitialData();
}

export function getDefaultDocxBase64() {
  const candidates = [
    path.join(__dirname, 'default-template.docx'),
    path.join(process.cwd(), 'server', 'default-template.docx'),
    path.join(process.cwd(), 'public', 'templates', 'Doon School-BIl.docx'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p).toString('base64');
    }
  }
  return '';
}

function getDefaultTemplateConfig() {
  return {
    businessName: 'Live Security System',
    addressLabel: 'Address :',
    addressText: 'Sakriba Estate, Phase-4, Vatva, Ahmedabad',
    mobileLabel: 'Mobile Number :',
    mobileText: '7383859744',
    emailLabel: 'Email Id:',
    emailText: 'livecctvsystem@gmail.com',
    companyLabel: 'Compnay name:-',
    contactLabel: 'Name :-',
    invoiceNoLabel: 'Invoice No.',
    dateLabel: 'Date : -',
    lrNoLabel: 'LR/NO :',
    transportLabel: 'Transport Name : -',
    ewayBillLabel: 'E-way Bill No : -',
    validUptoLabel: 'Valid Up to : -',
    colSrNo: 'SR.NO',
    colDescription: 'Description',
    colGst: 'GST',
    colQuantity: 'Quantity',
    colRate: 'Rate',
    colMou: 'MOU',
    colAmount: 'Amount',
    netBillLabel: 'Net Bill Amount',
    totalLabel: 'Total',
    taxableValueLabel: 'TAXABLE VALUE',
    centralRateLabel: 'RATE',
    centralAmountLabel: 'Amount',
    stateTaxLabel: 'State Tex',
    stateRateLabel: 'RATE',
    stateAmountLabel: 'Amount',
    bankDetailsLabel: 'Bank Details : -',
    bankDetailsText: '',
    termsHeading: 'Terms & Conditions:-',
    term1Label: '1.Payment :',
    term1Text: '50% Advance & 50% After Successful Installation',
    term2Label: '2.Warranty :',
    term2Text: '2 Year from date of installation',
    signatureName: 'Mitesh',
    showLrNo: true,
    showTransport: true,
    showEwayBill: true,
    showGstColumn: true,
    showMouColumn: true,
    showTaxSummary: true,
    showBankDetails: true,
    showTerms: true,
    headerShadeHex: 'D9D9D9',
    borderColorHex: '000000',
    fontSizePt: 11,
  };
}

async function seedInitialData() {
  const now = new Date().toISOString();

  const existingUser = await queryGet('SELECT id FROM users LIMIT 1');
  if (!existingUser) {
    await queryRun(
      'INSERT INTO users (id, email, name, password_hash, pin_code, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ['user-mitesh', 'livecctvsystem@gmail.com', 'Mitesh', hashPassword('LiveSecurity@2026'), '1234', now]
    );
  }

  const existingProfile = await queryGet('SELECT id FROM business_profile LIMIT 1');
  if (!existingProfile) {
    await queryRun(
      `INSERT INTO business_profile (
        id, business_name, address, mobile, email, signature_name,
        gstin, pan, state, bank_details, upi_id, logo_data_url, signature_data_url,
        default_payment_terms, default_warranty_terms, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'default-profile',
        'Live Security System',
        'Sakriba Estate, Phase-4, Vatva, Ahmedabad',
        '7383859744',
        'livecctvsystem@gmail.com',
        'Mitesh',
        '',
        '',
        'Gujarat',
        '',
        '',
        '',
        '',
        '50% Advance & 50% After Successful Installation',
        '2 Year from date of installation',
        now,
      ]
    );
  }

  const existingNumbering = await queryGet('SELECT id FROM invoice_numbering LIMIT 1');
  if (!existingNumbering) {
    await queryRun(
      `INSERT INTO invoice_numbering (id, prefix, include_year, separator, next_seq, pad_length, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ['default-numbering', 'LS', 1, '-', 1, 3, now]
    );
  }

  const existingTemplate = await queryGet('SELECT id FROM word_templates LIMIT 1');
  let templateId = existingTemplate?.id;
  if (!existingTemplate) {
    templateId = 'default-template';
    const docxBase64 = getDefaultDocxBase64();
    await queryRun(
      `INSERT INTO word_templates (id, name, is_default, docx_base64, config_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        templateId,
        'Doon School Original Template',
        1,
        docxBase64,
        JSON.stringify(getDefaultTemplateConfig()),
        now,
      ]
    );
  }

  const existingCustomer = await queryGet('SELECT id FROM customers LIMIT 1');
  if (!existingCustomer) {
    const custId = 'cust-doon-school';
    await queryRun(
      `INSERT INTO customers (id, company_name, contact_person, mobile, email, address, gstin, state, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        custId,
        'Doon School Maninagar',
        'Jeetu Bhai',
        '',
        '',
        'Maninagar, Ahmedabad',
        '',
        'Gujarat',
        'Original invoice customer',
        now,
        now,
      ]
    );

    const p1 = 'prod-rack-wheel';
    const p2 = 'prod-cat6-cable';
    const p3 = 'prod-server-fitting';
    const prodSql = `INSERT INTO products (id, name, description, default_rate, gst_rate, tax_treatment, unit, sku, category, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await queryRun(prodSql, [p1, 'Rack for wheel', 'Rack for wheel', 625, 0, 'non_gst', 'PCS', 'LSS-RACK-01', 'Networking Hardware', now, now]);
    await queryRun(prodSql, [p2, 'Cat 6 Cable', 'Cat 6 Cable', 17, 0, 'non_gst', 'M', 'LSS-CAT6-01', 'Cables', now, now]);
    await queryRun(prodSql, [p3, 'Server Fitting Labour Cost', 'Server Fitting Labour Cost', 2000, 0, 'non_gst', 'JOB', 'LSS-SRV-01', 'Installation & Labour', now, now]);

    const existingInv = await queryGet('SELECT id FROM invoices LIMIT 1');
    if (!existingInv) {
      const invId = 'inv-2021';
      await queryRun(
        `INSERT INTO invoices (
          id, invoice_number, invoice_date, customer_id,
          customer_company_name, customer_contact_person, customer_mobile, customer_email,
          customer_address, customer_gstin, customer_state,
          lr_no, transport_name, eway_bill_no, eway_bill_valid_upto,
          pricing_mode, tax_mode, discount_type, discount_value, additional_charges,
          additional_charges_label, round_off, auto_round_off,
          subtotal, discount_amount, taxable_value, cgst_amount, sgst_amount, igst_amount, gst_total,
          total_amount, amount_in_words, paid_amount, outstanding_amount, payment_status,
          bank_details, terms_json, notes, template_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          invId,
          '2021',
          '2026-11-30',
          custId,
          'Doon School Maninagar',
          'Jeetu Bhai',
          '',
          '',
          'Maninagar, Ahmedabad',
          '',
          'Gujarat',
          '',
          '',
          '',
          '',
          'exclusive',
          'none',
          'fixed',
          0,
          0,
          'Additional Charges',
          0,
          1,
          11200,
          0,
          11200,
          0,
          0,
          0,
          0,
          11200,
          'Rupees Eleven Thousand Two Hundred Only',
          0,
          11200,
          'Unpaid',
          '',
          JSON.stringify([
            { label: '1.Payment :', text: '50% Advance & 50% After Successful Installation' },
            { label: '2.Warranty :', text: '2 Year from date of installation' },
          ]),
          '',
          templateId,
          now,
          now,
        ]
      );

      const itemSql = `INSERT INTO invoice_items (
        id, invoice_id, sort_order, product_id, description,
        quantity, unit, rate, gst_rate, tax_treatment,
        taxable_amount, gst_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      await queryRun(itemSql, [uid(), invId, 1, p1, 'Rack for wheel', 12, '', 625, 0, 'non_gst', 7500, 0, 7500]);
      await queryRun(itemSql, [uid(), invId, 2, p2, 'Cat 6 Cable', 100, 'M', 17, 0, 'non_gst', 1700, 0, 1700]);
      await queryRun(itemSql, [uid(), invId, 3, p3, 'Server Fitting Labour Cost', 1, '-', 2000, 0, 'non_gst', 2000, 0, 2000]);
    }
  }
}
