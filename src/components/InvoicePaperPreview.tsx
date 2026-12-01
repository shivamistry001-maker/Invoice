import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type { BusinessProfile, Invoice, InvoiceItem, InvoiceTerm, TemplateConfig } from '../types';
import { formatBillAmount, formatDisplayDate } from '../utils/calculations';

interface InvoicePaperPreviewProps {
  invoice: Invoice;
  businessProfile: BusinessProfile;
  config: TemplateConfig;
}

const A4_WIDTH_PX = 794; // 210mm at 96dpi
const A4_MIN_HEIGHT_PX = 1123; // 297mm at 96dpi

interface InvoicePageSheetProps {
  pageIdx: number;
  startIndex: number;
  pageItems: InvoiceItem[];
  isLast: boolean;
  scale: number;
  invoice: Invoice;
  businessProfile: BusinessProfile;
  config: TemplateConfig;
  terms: InvoiceTerm[];
  effTaxPct: string;
}

const InvoicePageSheet: React.FC<InvoicePageSheetProps> = memo(
  ({
    pageIdx,
    startIndex,
    pageItems,
    isLast,
    scale,
    invoice,
    businessProfile,
    config,
    terms,
    effTaxPct,
  }) => {
    const hostRef = useRef<HTMLDivElement>(null);
    // Page 0 renders immediately; subsequent pages lazy-mount near viewport for smooth multi-page scrolling
    const [shouldRender, setShouldRender] = useState(pageIdx === 0);

    useEffect(() => {
      if (shouldRender) return;
      const el = hostRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setShouldRender(true);
        return;
      }
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setShouldRender(true);
            obs.disconnect();
          }
        },
        { rootMargin: '400px 0px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, [shouldRender]);

    const shadeBg = `#${(config.headerShadeHex || 'D9D9D9').replace('#', '')}`;
    const borderColor = `#${(config.borderColorHex || '000000').replace('#', '')}`;
    const cellBorder = `1px solid ${borderColor}`;

    const bizName = businessProfile.business_name || config.businessName;
    const bizAddress = businessProfile.address || config.addressText;
    const bizMobile = businessProfile.mobile || config.mobileText;
    const bizEmail = businessProfile.email || config.emailText;
    const signName = businessProfile.signature_name || config.signatureName || 'Mitesh';

    return (
      <div
        ref={hostRef}
        style={{
          width: `${A4_WIDTH_PX * scale}px`,
          height: `${A4_MIN_HEIGHT_PX * scale}px`,
          contain: 'layout paint',
        }}
        className="relative shrink-0 overflow-hidden bg-white shadow-md"
      >
        {!shouldRender ? (
          <div className="flex h-full w-full flex-col justify-between p-6 animate-pulse">
            <div className="mx-auto h-8 w-2/3 rounded bg-slate-100" />
            <div className="space-y-2">
              <div className="h-4 w-full rounded bg-slate-100" />
              <div className="h-4 w-5/6 rounded bg-slate-100" />
              <div className="h-4 w-4/6 rounded bg-slate-100" />
            </div>
            <div className="text-center text-xs text-slate-400">Page {pageIdx + 1}</div>
          </div>
        ) : (
          <div
            style={{
              width: `${A4_WIDTH_PX}px`,
              minHeight: `${A4_MIN_HEIGHT_PX}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              padding: '48px',
              fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
              fontSize: `${config.fontSizePt || 11}pt`,
              lineHeight: 1.25,
              color: '#000000',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Original Word Header Table (header1.xml) */}
            <div
              style={{
                width: '82%',
                margin: '0 auto 14px auto',
                border: cellBorder,
                padding: '6px 10px',
                textAlign: 'center',
                position: 'relative',
              }}
            >
              {businessProfile.logo_data_url && (
                <img
                  src={businessProfile.logo_data_url}
                  alt="Logo"
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: '44px',
                    width: '44px',
                    objectFit: 'contain',
                  }}
                />
              )}
              <div style={{ fontSize: '12pt', fontWeight: 700 }}>{bizName}</div>
              <div>
                <span style={{ fontWeight: 700 }}>{config.addressLabel} </span>
                <span>{bizAddress}</span>
              </div>
              <div>
                <span style={{ fontWeight: 700 }}>{config.mobileLabel} </span>
                <span>{bizMobile} </span>
                <span style={{ fontWeight: 700 }}>{config.emailLabel} </span>
                <span>{bizEmail}</span>
              </div>
              {businessProfile.gstin && (
                <div style={{ fontSize: '9.5pt' }}>
                  <span style={{ fontWeight: 700 }}>GSTIN: </span>
                  <span>{businessProfile.gstin}</span>
                  {businessProfile.pan && <span> &nbsp; PAN: {businessProfile.pan}</span>}
                </div>
              )}
            </div>

            {/* Main Original Document Table (document.xml) */}
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                tableLayout: 'fixed',
                border: cellBorder,
                flex: 1,
              }}
            >
              <colgroup>
                <col style={{ width: '7.5%' }} />
                <col style={{ width: '44.5%' }} />
                <col style={{ width: '10.6%' }} />
                <col style={{ width: '9.6%' }} />
                <col style={{ width: '9.9%' }} />
                <col style={{ width: '6.6%' }} />
                <col style={{ width: '11.3%' }} />
              </colgroup>
              <tbody>
                {pageIdx === 0 && (
                  <>
                    <tr>
                      <td
                        colSpan={2}
                        rowSpan={5}
                        style={{
                          border: cellBorder,
                          padding: '5px 8px',
                          verticalAlign: 'top',
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 700, textDecoration: 'underline' }}>
                            {config.companyLabel}
                          </span>{' '}
                          <span>{invoice.customer_company_name}</span>
                        </div>
                        <div style={{ marginTop: '3px' }}>
                          <span style={{ fontWeight: 700, textDecoration: 'underline' }}>
                            {config.contactLabel}
                          </span>{' '}
                          <span>{invoice.customer_contact_person}</span>
                        </div>
                        {invoice.customer_address && (
                          <div style={{ marginTop: '3px', fontSize: '9.5pt' }}>
                            <span style={{ fontWeight: 700 }}>Address: </span>
                            {invoice.customer_address}
                          </div>
                        )}
                        {invoice.customer_mobile && (
                          <div style={{ fontSize: '9.5pt' }}>
                            <span style={{ fontWeight: 700 }}>Mobile: </span>
                            {invoice.customer_mobile}
                          </div>
                        )}
                        {invoice.customer_gstin && (
                          <div style={{ fontSize: '9.5pt' }}>
                            <span style={{ fontWeight: 700 }}>GSTIN: </span>
                            {invoice.customer_gstin}
                          </div>
                        )}
                      </td>
                      <td
                        colSpan={3}
                        style={{ border: cellBorder, padding: '3px 7px', verticalAlign: 'top' }}
                      >
                        <div>{config.invoiceNoLabel}</div>
                        <div style={{ fontWeight: 700 }}>{invoice.invoice_number}</div>
                      </td>
                      <td
                        colSpan={2}
                        style={{ border: cellBorder, padding: '3px 7px', verticalAlign: 'top' }}
                      >
                        <div>{config.dateLabel}</div>
                        <div>{formatDisplayDate(invoice.invoice_date)}</div>
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={3} style={{ border: cellBorder, padding: '4px 7px' }}>
                        {config.showLrNo ? `${config.lrNoLabel} ${invoice.lr_no || ''}` : ''}
                      </td>
                      <td colSpan={2} style={{ border: cellBorder, padding: '4px 7px' }} />
                    </tr>
                    <tr>
                      <td colSpan={5} style={{ border: cellBorder, padding: '4px 7px' }}>
                        {config.showTransport
                          ? `${config.transportLabel} ${invoice.transport_name || ''}`
                          : ''}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={5} style={{ border: cellBorder, padding: '3px 7px' }}>
                        {config.showEwayBill
                          ? `${config.ewayBillLabel} ${invoice.eway_bill_no || ''}`
                          : ''}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={5} style={{ border: cellBorder, padding: '3px 7px' }}>
                        {config.showEwayBill
                          ? `${config.validUptoLabel} ${invoice.eway_bill_valid_upto || ''}`
                          : ''}
                      </td>
                    </tr>
                  </>
                )}

                {/* Shaded Item Header Row */}
                <tr style={{ backgroundColor: shadeBg, fontWeight: 700 }}>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>{config.colSrNo}</td>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>{config.colDescription}</td>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>
                    {config.showGstColumn ? config.colGst : ''}
                  </td>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>{config.colQuantity}</td>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>{config.colRate}</td>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>
                    {config.showMouColumn ? config.colMou : ''}
                  </td>
                  <td style={{ border: cellBorder, padding: '5px 6px' }}>{config.colAmount}</td>
                </tr>

                {/* Item Body Box */}
                <tr style={{ height: isLast ? '370px' : '720px' }}>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top', textAlign: 'center' }}>
                    {pageItems.map((it, idx) => (
                      <div key={it.id} style={{ minHeight: '22px' }}>
                        {startIndex + idx + 1}.
                      </div>
                    ))}
                  </td>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top' }}>
                    {pageItems.map((it) => (
                      <div key={it.id} style={{ minHeight: '22px', whiteSpace: 'pre-wrap' }}>
                        {it.description}
                      </div>
                    ))}
                  </td>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top', textAlign: 'center' }}>
                    {pageItems.map((it) => (
                      <div key={it.id} style={{ minHeight: '22px' }}>
                        {!config.showGstColumn
                          ? ''
                          : invoice.tax_mode === 'none' || it.tax_treatment !== 'taxable'
                            ? it.tax_treatment === 'exempt'
                              ? 'Exempt'
                              : '-'
                            : `${it.gst_rate}%`}
                      </div>
                    ))}
                  </td>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top', textAlign: 'center' }}>
                    {pageItems.map((it) => (
                      <div key={it.id} style={{ minHeight: '22px' }}>
                        {it.quantity === 0
                          ? '-'
                          : it.unit && it.unit !== '-'
                            ? `${it.quantity} ${it.unit}`
                            : it.quantity}
                      </div>
                    ))}
                  </td>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top', textAlign: 'center' }}>
                    {pageItems.map((it) => (
                      <div key={it.id} style={{ minHeight: '22px' }}>
                        {formatBillAmount(it.rate)}
                      </div>
                    ))}
                  </td>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top', textAlign: 'center' }}>
                    {pageItems.map((it) => (
                      <div key={it.id} style={{ minHeight: '22px' }}>
                        {config.showMouColumn ? it.unit || '-' : ''}
                      </div>
                    ))}
                  </td>
                  <td style={{ border: cellBorder, padding: '6px', verticalAlign: 'top', textAlign: 'center' }}>
                    {pageItems.map((it) => (
                      <div key={it.id} style={{ minHeight: '22px' }}>
                        {formatBillAmount(it.taxable_amount)}
                      </div>
                    ))}
                  </td>
                </tr>

                {isLast && (
                  <>
                    {/* Subtotal row */}
                    <tr style={{ height: '38px' }}>
                      <td style={{ border: cellBorder }} />
                      <td style={{ border: cellBorder }} />
                      <td style={{ border: cellBorder }} />
                      <td style={{ border: cellBorder }} />
                      <td style={{ border: cellBorder }} />
                      <td style={{ border: cellBorder }} />
                      <td style={{ border: cellBorder, textAlign: 'center', padding: '4px' }}>
                        {formatBillAmount(invoice.subtotal)}
                      </td>
                    </tr>

                    {/* Net Bill Amount / Total row */}
                    <tr>
                      <td colSpan={3} style={{ border: cellBorder, padding: '5px 7px' }}>
                        <div>
                          ** <span style={{ fontWeight: 700 }}>{config.netBillLabel}**</span>
                        </div>
                        {(invoice.discount_amount > 0 ||
                          invoice.additional_charges > 0 ||
                          invoice.round_off !== 0) && (
                          <div style={{ fontSize: '9pt', marginTop: '2px' }}>
                            {invoice.discount_amount > 0 &&
                              `Discount: -${formatBillAmount(invoice.discount_amount)} `}
                            {invoice.additional_charges > 0 &&
                              `· ${invoice.additional_charges_label || 'Charges'}: +${formatBillAmount(invoice.additional_charges)} `}
                            {invoice.round_off !== 0 &&
                              `· Round-off: ${invoice.round_off > 0 ? '+' : ''}${invoice.round_off.toFixed(2)}`}
                          </div>
                        )}
                      </td>
                      <td colSpan={1} style={{ border: cellBorder }} />
                      <td colSpan={2} style={{ border: cellBorder, padding: '5px 7px', fontWeight: 700 }}>
                        {config.totalLabel}
                      </td>
                      <td
                        style={{
                          border: cellBorder,
                          padding: '5px 4px',
                          fontWeight: 700,
                          fontSize: '12pt',
                          textAlign: 'center',
                        }}
                      >
                        {formatBillAmount(invoice.total_amount)}
                      </td>
                    </tr>

                    {/* Tax Summary Rows */}
                    <tr>
                      <td colSpan={2} rowSpan={2} style={{ border: cellBorder, padding: '4px 7px' }} />
                      <td
                        rowSpan={2}
                        style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700, verticalAlign: 'top' }}
                      >
                        {config.taxableValueLabel}
                      </td>
                      <td colSpan={2} style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700 }}>
                        {invoice.tax_mode === 'igst' ? 'IGST RATE' : config.centralRateLabel}
                      </td>
                      <td colSpan={2} style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700 }}>
                        {invoice.tax_mode === 'igst' ? '-' : config.stateTaxLabel}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700 }} />
                      <td style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700 }}>
                        {config.centralAmountLabel}
                      </td>
                      <td style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700 }}>
                        {config.stateRateLabel}
                      </td>
                      <td style={{ border: cellBorder, padding: '4px 6px', fontWeight: 700 }}>
                        {config.stateAmountLabel}
                      </td>
                    </tr>
                    <tr style={{ height: '48px' }}>
                      <td colSpan={2} style={{ border: cellBorder, padding: '4px 7px', fontSize: '9pt' }}>
                        <span style={{ fontWeight: 700 }}>Amount in Words: </span>
                        <span>{invoice.amount_in_words}</span>
                      </td>
                      <td style={{ border: cellBorder, textAlign: 'center', padding: '4px' }}>
                        {config.showTaxSummary && invoice.tax_mode !== 'none' && invoice.gst_total > 0
                          ? formatBillAmount(invoice.taxable_value)
                          : ''}
                      </td>
                      <td style={{ border: cellBorder, textAlign: 'center', padding: '4px' }}>
                        {config.showTaxSummary && invoice.tax_mode !== 'none' && invoice.gst_total > 0
                          ? effTaxPct
                          : ''}
                      </td>
                      <td style={{ border: cellBorder, textAlign: 'center', padding: '4px' }}>
                        {config.showTaxSummary && invoice.tax_mode === 'cgst_sgst' && invoice.gst_total > 0
                          ? formatBillAmount(invoice.cgst_amount)
                          : config.showTaxSummary && invoice.tax_mode === 'igst' && invoice.gst_total > 0
                            ? formatBillAmount(invoice.igst_amount)
                            : ''}
                      </td>
                      <td style={{ border: cellBorder, textAlign: 'center', padding: '4px' }}>
                        {config.showTaxSummary && invoice.tax_mode === 'cgst_sgst' && invoice.gst_total > 0
                          ? effTaxPct
                          : ''}
                      </td>
                      <td style={{ border: cellBorder, textAlign: 'center', padding: '4px' }}>
                        {config.showTaxSummary && invoice.tax_mode === 'cgst_sgst' && invoice.gst_total > 0
                          ? formatBillAmount(invoice.sgst_amount)
                          : ''}
                      </td>
                    </tr>

                    {/* Bank Details Row */}
                    <tr>
                      <td colSpan={7} style={{ border: cellBorder, padding: '5px 7px', fontSize: '10pt' }}>
                        {config.showBankDetails
                          ? `${config.bankDetailsLabel} ${
                              invoice.bank_details ||
                              businessProfile.bank_details ||
                              config.bankDetailsText ||
                              ''
                            }${businessProfile.upi_id ? ` | UPI: ${businessProfile.upi_id}` : ''}`
                          : ''}
                      </td>
                    </tr>

                    {/* Terms & Conditions + Signature Row */}
                    <tr style={{ height: '90px' }}>
                      <td colSpan={4} style={{ border: cellBorder, padding: '6px 8px', verticalAlign: 'top' }}>
                        {config.showTerms && (
                          <>
                            <div style={{ fontWeight: 700, textDecoration: 'underline', marginBottom: '4px' }}>
                              {config.termsHeading}
                            </div>
                            {terms.map((t, idx) => (
                              <div key={idx} style={{ fontSize: '10pt', marginBottom: '2px' }}>
                                <span style={{ fontWeight: 700 }}>{t.label} </span>
                                <span>{t.text}</span>
                              </div>
                            ))}
                          </>
                        )}
                      </td>
                      <td
                        colSpan={3}
                        style={{
                          border: cellBorder,
                          padding: '6px 8px',
                          textAlign: 'center',
                          verticalAlign: 'middle',
                        }}
                      >
                        {businessProfile.signature_data_url && (
                          <img
                            src={businessProfile.signature_data_url}
                            alt="Signature"
                            style={{ height: '38px', margin: '0 auto 2px auto', objectFit: 'contain' }}
                          />
                        )}
                        <div style={{ fontSize: '26pt', fontStyle: 'italic' }}>{signName}</div>
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }
);

export const InvoicePaperPreview: React.FC<InvoicePaperPreviewProps> = ({
  invoice,
  businessProfile,
  config,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.42);
  const [zoomMultiplier, setZoomMultiplier] = useState(1);

  useEffect(() => {
    const updateScale = () => {
      if (!containerRef.current) return;
      const avail = Math.max(280, containerRef.current.clientWidth - 16);
      const nextFit = Math.min(1, avail / A4_WIDTH_PX);
      setFitScale((prev) => (Math.abs(prev - nextFit) > 0.005 ? nextFit : prev));
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  const scale = fitScale * zoomMultiplier;

  const pages = useMemo(() => {
    const items = invoice.items || [];
    const ITEMS_PER_PAGE = 16;
    const out: Array<{ items: InvoiceItem[]; isLast: boolean; startIndex: number }> = [];
    if (items.length === 0) {
      out.push({ items: [], isLast: true, startIndex: 0 });
    } else {
      for (let i = 0; i < items.length; i += ITEMS_PER_PAGE) {
        const slice = items.slice(i, i + ITEMS_PER_PAGE);
        out.push({
          items: slice,
          isLast: i + ITEMS_PER_PAGE >= items.length,
          startIndex: i,
        });
      }
    }
    return out;
  }, [invoice.items]);

  const terms = useMemo(
    () =>
      invoice.terms && invoice.terms.length > 0
        ? invoice.terms
        : [
            {
              label: config.term1Label,
              text: businessProfile.default_payment_terms || config.term1Text,
            },
            {
              label: config.term2Label,
              text: businessProfile.default_warranty_terms || config.term2Text,
            },
          ],
    [invoice.terms, config, businessProfile]
  );

  const effTaxPct = useMemo(
    () =>
      invoice.tax_mode === 'cgst_sgst' && invoice.taxable_value > 0
        ? `${((invoice.cgst_amount / invoice.taxable_value) * 100).toFixed(1).replace(/\.0$/, '')}%`
        : invoice.tax_mode === 'igst' && invoice.taxable_value > 0
          ? `${((invoice.igst_amount / invoice.taxable_value) * 100).toFixed(1).replace(/\.0$/, '')}%`
          : '',
    [invoice.tax_mode, invoice.taxable_value, invoice.cgst_amount, invoice.igst_amount]
  );

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-100 px-3 py-1.5">
        <span className="text-xs font-medium text-slate-600">
          A4 Word Template Preview ({Math.round(scale * 100)}%)
          {pages.length > 1 ? ` · ${pages.length} pages` : ''}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomMultiplier((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
            aria-label="Zoom out"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs active:bg-slate-200"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomMultiplier(1)}
            aria-label="Reset zoom"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs active:bg-slate-200"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomMultiplier((z) => Math.min(2.25, +(z + 0.25).toFixed(2)))}
            aria-label="Zoom in"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-xs active:bg-slate-200"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Only allow horizontal pan when user zooms in above fit-to-screen, preventing vertical scroll friction */}
      <div
        ref={containerRef}
        className={`w-full rounded-xl border border-slate-200 bg-slate-200/70 p-2 ${
          zoomMultiplier > 1 ? 'scroll-touch overflow-x-auto' : 'overflow-x-hidden'
        }`}
        style={{ touchAction: zoomMultiplier > 1 ? 'pan-x pan-y pinch-zoom' : 'pan-y pinch-zoom' }}
      >
        <div className="flex flex-col items-center gap-4">
          {pages.map((page, pageIdx) => (
            <InvoicePageSheet
              key={pageIdx}
              pageIdx={pageIdx}
              startIndex={page.startIndex}
              pageItems={page.items}
              isLast={page.isLast}
              scale={scale}
              invoice={invoice}
              businessProfile={businessProfile}
              config={config}
              terms={terms}
              effTaxPct={effTaxPct}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
