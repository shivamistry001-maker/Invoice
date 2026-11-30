-- Supabase / PostgreSQL Schema for Live Security System Billing App
-- Mirrors the SQLite schema in server/db.mjs for optional cloud deployment.

create extension if not exists "pgcrypto";

create table if not exists public.business_profile (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  business_name text not null default 'Live Security System',
  address text not null default 'Sakriba Estate, Phase-4, Vatva, Ahmedabad',
  mobile text not null default '7383859744',
  email text not null default 'livecctvsystem@gmail.com',
  signature_name text not null default 'Mitesh',
  gstin text default '',
  pan text default '',
  state text default 'Gujarat',
  bank_details text default '',
  upi_id text default '',
  logo_data_url text default '',
  signature_data_url text default '',
  default_payment_terms text not null default '50% Advance & 50% After Successful Installation',
  default_warranty_terms text not null default '2 Year from date of installation',
  updated_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  company_name text not null,
  contact_person text default '',
  mobile text default '',
  email text default '',
  address text default '',
  gstin text default '',
  state text default 'Gujarat',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  description text default '',
  default_rate numeric(12,2) not null default 0,
  gst_rate numeric(5,2) not null default 0,
  tax_treatment text not null default 'non_gst' check (tax_treatment in ('non_gst', 'taxable', 'exempt')),
  unit text default 'PCS',
  sku text default '',
  category text default 'Security Equipment',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.word_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null default 'Live Security Original Template',
  is_default boolean not null default true,
  docx_base64 text not null,
  config_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.invoice_numbering (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  prefix text not null default 'LS',
  include_year boolean not null default true,
  separator text not null default '-',
  next_seq integer not null default 1,
  pad_length integer not null default 3,
  updated_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  invoice_number text not null unique,
  invoice_date date not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_company_name text not null,
  customer_contact_person text default '',
  customer_mobile text default '',
  customer_email text default '',
  customer_address text default '',
  customer_gstin text default '',
  customer_state text default '',
  lr_no text default '',
  transport_name text default '',
  eway_bill_no text default '',
  eway_bill_valid_upto text default '',
  pricing_mode text not null default 'exclusive' check (pricing_mode in ('exclusive', 'inclusive')),
  tax_mode text not null default 'none' check (tax_mode in ('none', 'cgst_sgst', 'igst')),
  discount_type text not null default 'fixed' check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12,2) not null default 0,
  additional_charges numeric(12,2) not null default 0,
  additional_charges_label text default 'Additional Charges',
  round_off numeric(12,2) not null default 0,
  auto_round_off boolean not null default true,
  subtotal numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  taxable_value numeric(12,2) not null default 0,
  cgst_amount numeric(12,2) not null default 0,
  sgst_amount numeric(12,2) not null default 0,
  igst_amount numeric(12,2) not null default 0,
  gst_total numeric(12,2) not null default 0,
  total_amount numeric(12,2) not null default 0,
  amount_in_words text default '',
  paid_amount numeric(12,2) not null default 0,
  outstanding_amount numeric(12,2) not null default 0,
  payment_status text not null default 'Unpaid' check (payment_status in ('Unpaid', 'Partially Paid', 'Paid')),
  bank_details text default '',
  terms_json jsonb not null default '[]'::jsonb,
  notes text default '',
  template_id uuid references public.word_templates(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  sort_order integer not null default 0,
  product_id uuid references public.products(id) on delete set null,
  description text not null,
  quantity numeric(12,3) not null default 1,
  unit text default '',
  rate numeric(12,2) not null default 0,
  gst_rate numeric(5,2) not null default 0,
  tax_treatment text not null default 'non_gst' check (tax_treatment in ('non_gst', 'taxable', 'exempt')),
  taxable_amount numeric(12,2) not null default 0,
  gst_amount numeric(12,2) not null default 0,
  line_total numeric(12,2) not null default 0
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount numeric(12,2) not null,
  payment_date date not null,
  payment_method text not null default 'UPI',
  transaction_ref text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.business_profile enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.word_templates enable row level security;
alter table public.invoice_numbering enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;

create policy "owner_access_business" on public.business_profile for all using (auth.uid() = user_id);
create policy "owner_access_customers" on public.customers for all using (auth.uid() = user_id);
create policy "owner_access_products" on public.products for all using (auth.uid() = user_id);
create policy "owner_access_templates" on public.word_templates for all using (auth.uid() = user_id);
create policy "owner_access_numbering" on public.invoice_numbering for all using (auth.uid() = user_id);
create policy "owner_access_invoices" on public.invoices for all using (auth.uid() = user_id);
create policy "owner_access_items" on public.invoice_items for all using (
  exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid())
);
create policy "owner_access_payments" on public.payments for all using (
  exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid())
);
