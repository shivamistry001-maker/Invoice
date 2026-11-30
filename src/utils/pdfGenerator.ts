import { jsPDF } from 'jspdf';
import type { BusinessProfile, Invoice, TemplateConfig } from '../types';
import { formatBillAmount, formatDisplayDate } from './calculations';

/**
 * Generates a crisp, multi-page A4 PDF preserving the exact structure,
 * column proportions, borders, header box, and sections of Doon School-BIl.docx.
 */
export function generateInvoicePdfBlob(
  invoice: Invoice,
  businessProfile: BusinessProfile,
  config: TemplateConfig
): Blob {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 12.7; // 720 dxa = 0.5 inch
  const contentW = pageW - margin * 2; // 184.6 mm

  // Exact proportional column widths from Doon School-BIl.docx (10970 dxa total)
  const colRatios = {
    srNo: 823 / 10970,
    desc: (4021 + 370 + 482) / 10970, // description + spacer
    gst: 1168 / 10970,
    qty: 1057 / 10970,
    rate: 1087 / 10970,
    mou: 720 / 10970,
    amount: 1242 / 10970,
  };

  const wSr = contentW * colRatios.srNo;
  const wDesc = contentW * colRatios.desc;
  const wGst = contentW * colRatios.gst;
  const wQty = contentW * colRatios.qty;
  const wRate = contentW * colRatios.rate;
  const wMou = contentW * colRatios.mou;
  const wAmt = contentW * colRatios.amount;

  const leftBlockW = contentW * (5214 / 10970);
  const midMetaW = contentW * (2946 / 10970);
  const rightMetaW = contentW - leftBlockW - midMetaW;

  const borderHex = config.borderColorHex ? `#${config.borderColorHex.replace('#', '')}` : '#000000';
  const shadeHex = config.headerShadeHex ? `#${config.headerShadeHex.replace('#', '')}` : '#D9D9D9';

  const setBorderColor = () => {
    doc.setDrawColor(borderHex);
    doc.setLineWidth(0.25);
  };

  const drawBusinessHeader = (): number => {
    const hdrW = contentW * (9016 / 10970);
    const hdrX = (pageW - hdrW) / 2;
    const hdrY = margin;

    const bizName = businessProfile.business_name || config.businessName;
    const addr = businessProfile.address || config.addressText;
    const mob = businessProfile.mobile || config.mobileText;
    const email = businessProfile.email || config.emailText;

    const hasLogo = Boolean(businessProfile.logo_data_url);
    const hasGstin = Boolean(businessProfile.gstin);
    const hdrH = hasGstin ? 22 : 18;

    setBorderColor();
    doc.rect(hdrX, hdrY, hdrW, hdrH);

    if (hasLogo) {
      try {
        doc.addImage(businessProfile.logo_data_url, 'PNG', hdrX + 2.5, hdrY + 2.5, 13, 13);
      } catch {
        // Ignore invalid image data URL
      }
    }

    doc.setTextColor('#000000');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(bizName, pageW / 2, hdrY + 5.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(`${config.addressLabel} ${addr}`, pageW / 2, hdrY + 10.5, {
      align: 'center',
      maxWidth: hdrW - 8,
    });
    doc.text(
      `${config.mobileLabel} ${mob}   ${config.emailLabel} ${email}`,
      pageW / 2,
      hdrY + 15.2,
      { align: 'center', maxWidth: hdrW - 8 }
    );

    if (hasGstin) {
      doc.setFontSize(8.5);
      doc.text(
        `GSTIN: ${businessProfile.gstin}${businessProfile.pan ? `   PAN: ${businessProfile.pan}` : ''}`,
        pageW / 2,
        hdrY + 19.6,
        { align: 'center' }
      );
    }

    return hdrY + hdrH + 4;
  };

  const drawItemTableHeader = (y: number): number => {
    const h = 7;
    const hex = shadeHex.replace('#', '');
    const r = parseInt(hex.slice(0, 2), 16) || 217;
    const g = parseInt(hex.slice(2, 4), 16) || 217;
    const b = parseInt(hex.slice(4, 6), 16) || 217;

    setBorderColor();
    doc.setFillColor(r, g, b);
    doc.rect(margin, y, contentW, h, 'FD');

    const cols = [
      { label: config.colSrNo, w: wSr },
      { label: config.colDescription, w: wDesc },
      { label: config.showGstColumn ? config.colGst : '', w: wGst },
      { label: config.colQuantity, w: wQty },
      { label: config.colRate, w: wRate },
      { label: config.showMouColumn ? config.colMou : '', w: wMou },
      { label: config.colAmount, w: wAmt },
    ];

    let x = margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor('#000000');

    cols.forEach((col, i) => {
      if (i > 0) doc.line(x, y, x, y + h);
      doc.text(col.label, x + 2, y + 4.8);
      x += col.w;
    });

    return y + h;
  };

  let curY = drawBusinessHeader();

  // Top Metadata Block (Customer on Left, Invoice No / Date / LR / Transport / E-way on Right)
  const metaRows = [
    { h: 10.5, split: true },
    { h: 7, label: config.showLrNo ? `${config.lrNoLabel} ${invoice.lr_no || ''}` : '' },
    { h: 6.5, label: config.showTransport ? `${config.transportLabel} ${invoice.transport_name || ''}` : '' },
    { h: 6.5, label: config.showEwayBill ? `${config.ewayBillLabel} ${invoice.eway_bill_no || ''}` : '' },
    { h: 6.5, label: config.showEwayBill ? `${config.validUptoLabel} ${invoice.eway_bill_valid_upto || ''}` : '' },
  ];

  // Prepare customer text lines to ensure box expands if address is long
  doc.setFontSize(9.5);
  const custLines: Array<{ label: string; value: string; underline?: boolean }> = [
    { label: `${config.companyLabel} `, value: invoice.customer_company_name || '', underline: true },
    { label: `${config.contactLabel} `, value: invoice.customer_contact_person || '', underline: true },
  ];
  if (invoice.customer_address) custLines.push({ label: 'Address: ', value: invoice.customer_address });
  if (invoice.customer_mobile) custLines.push({ label: 'Mobile: ', value: invoice.customer_mobile });
  if (invoice.customer_gstin) custLines.push({ label: 'GSTIN: ', value: invoice.customer_gstin });

  const totalMetaH = Math.max(
    metaRows.reduce((s, r) => s + r.h, 0),
    custLines.length * 5.2 + 6
  );

  setBorderColor();
  doc.rect(margin, curY, contentW, totalMetaH);
  doc.line(margin + leftBlockW, curY, margin + leftBlockW, curY + totalMetaH);

  // Render Left Customer Block
  let cy = curY + 5;
  custLines.forEach((cl) => {
    doc.setFont('helvetica', 'bold');
    const lblW = doc.getTextWidth(cl.label);
    doc.text(cl.label, margin + 2.5, cy);
    if (cl.underline) {
      doc.setLineWidth(0.2);
      doc.line(margin + 2.5, cy + 0.7, margin + 2.5 + lblW - 1, cy + 0.7);
    }
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(cl.value, leftBlockW - lblW - 5);
    doc.text(wrapped, margin + 2.5 + lblW, cy);
    cy += Math.max(1, wrapped.length) * 4.8;
  });

  // Render Right Metadata Rows
  let ry = curY;
  const rx = margin + leftBlockW;
  const rightTotalW = midMetaW + rightMetaW;
  const scaleFactor = totalMetaH / metaRows.reduce((s, r) => s + r.h, 0);

  metaRows.forEach((mr, idx) => {
    const rh = mr.h * scaleFactor;
    if (idx > 0) doc.line(rx, ry, rx + rightTotalW, ry);

    if (mr.split) {
      doc.line(rx + midMetaW, ry, rx + midMetaW, ry + rh);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text(config.invoiceNoLabel, rx + 2.2, ry + 4.2);
      doc.setFont('helvetica', 'bold');
      doc.text(invoice.invoice_number || '', rx + 2.2, ry + 8.8);

      doc.setFont('helvetica', 'normal');
      doc.text(config.dateLabel, rx + midMetaW + 2.2, ry + 4.2);
      doc.text(formatDisplayDate(invoice.invoice_date), rx + midMetaW + 2.2, ry + 8.8);
    } else if (idx === 1) {
      doc.line(rx + midMetaW, ry, rx + midMetaW, ry + rh);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text((mr.label || '').trim(), rx + 2.2, ry + 4.8);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.text((mr.label || '').trim(), rx + 2.2, ry + 4.6);
    }
    ry += rh;
  });

  curY += totalMetaH;
  curY = drawItemTableHeader(curY);

  // Item Rows with automatic multi-page continuation
  const footerReservedH = 78; // Subtotal + Net Bill + Tax Table + Bank + Terms/Sign
  const colStarts = [
    margin,
    margin + wSr,
    margin + wSr + wDesc,
    margin + wSr + wDesc + wGst,
    margin + wSr + wDesc + wGst + wQty,
    margin + wSr + wDesc + wGst + wQty + wRate,
    margin + wSr + wDesc + wGst + wQty + wRate + wMou,
  ];

  const drawVerticalLines = (y1: number, y2: number) => {
    setBorderColor();
    doc.line(margin, y1, margin, y2);
    colStarts.slice(1).forEach((x) => doc.line(x, y1, x, y2));
    doc.line(margin + contentW, y1, margin + contentW, y2);
  };

  let tableSectionTopY = curY;
  const items = invoice.items || [];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);

  items.forEach((it, idx) => {
    const descLines = doc.splitTextToSize(it.description || '', wDesc - 4);
    const rowH = Math.max(6.2, descLines.length * 4.5 + 1.8);

    // If adding this item overflows current page (leaving room on last page or bottom margin)
    if (curY + rowH > pageH - margin - 20) {
      drawVerticalLines(tableSectionTopY, curY);
      doc.line(margin, curY, margin + contentW, curY);
      doc.addPage();
      curY = drawBusinessHeader();
      curY = drawItemTableHeader(curY);
      tableSectionTopY = curY;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
    }

    doc.text(`${idx + 1}.`, colStarts[0] + wSr / 2, curY + 4.4, { align: 'center' });
    doc.text(descLines, colStarts[1] + 2, curY + 4.4);

    if (config.showGstColumn) {
      const gstStr =
        invoice.tax_mode === 'none' || it.tax_treatment !== 'taxable'
          ? it.tax_treatment === 'exempt'
            ? 'Exempt'
            : '-'
          : `${it.gst_rate}%`;
      doc.text(gstStr, colStarts[2] + wGst / 2, curY + 4.4, { align: 'center' });
    }

    const qtyStr =
      it.quantity === 0
        ? '-'
        : it.unit && it.unit !== '-'
          ? `${it.quantity} ${it.unit}`
          : String(it.quantity);
    doc.text(qtyStr, colStarts[3] + wQty / 2, curY + 4.4, { align: 'center' });
    doc.text(formatBillAmount(it.rate), colStarts[4] + wRate / 2, curY + 4.4, { align: 'center' });
    if (config.showMouColumn) {
      doc.text(it.unit || '-', colStarts[5] + wMou / 2, curY + 4.4, { align: 'center' });
    }
    doc.text(formatBillAmount(it.taxable_amount), colStarts[6] + wAmt / 2, curY + 4.4, { align: 'center' });

    curY += rowH;
  });

  // Check if footer fits on current page; if not, close table and move to next page
  if (curY + footerReservedH > pageH - margin) {
    drawVerticalLines(tableSectionTopY, curY);
    doc.line(margin, curY, margin + contentW, curY);
    doc.addPage();
    curY = drawBusinessHeader();
    curY = drawItemTableHeader(curY);
    tableSectionTopY = curY;
  }

  // Pad remaining vertical height in item box so page 1 matches original tall invoice box
  const targetFooterTop = pageH - margin - footerReservedH;
  if (curY < targetFooterTop - 8) {
    curY = targetFooterTop - 8;
  }

  drawVerticalLines(tableSectionTopY, curY);

  // Subtotal row (Row 7)
  const subH = 8;
  drawVerticalLines(curY, curY + subH);
  doc.line(colStarts[6], curY, margin + contentW, curY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(formatBillAmount(invoice.subtotal), colStarts[6] + wAmt / 2, curY + 5.2, { align: 'center' });
  curY += subH;
  doc.line(margin, curY, margin + contentW, curY);

  // Net Bill Amount & Total Row (Row 8)
  const netLines: string[] = [];
  if (invoice.discount_amount > 0) netLines.push(`Discount: -${formatBillAmount(invoice.discount_amount)}`);
  if (invoice.additional_charges > 0)
    netLines.push(`${invoice.additional_charges_label || 'Charges'}: +${formatBillAmount(invoice.additional_charges)}`);
  if (invoice.round_off !== 0)
    netLines.push(`Round-off: ${invoice.round_off > 0 ? '+' : ''}${invoice.round_off.toFixed(2)}`);

  const netRowH = netLines.length > 0 ? 7 + netLines.length * 3.8 : 7.5;
  const colNet1 = margin + contentW * (6590 / 10970);
  const colNet2 = colNet1 + contentW * (1331 / 10970);
  const colNet3 = colNet2 + contentW * (1807 / 10970);

  setBorderColor();
  doc.rect(margin, curY, contentW, netRowH);
  doc.line(colNet1, curY, colNet1, curY + netRowH);
  doc.line(colNet2, curY, colNet2, curY + netRowH);
  doc.line(colNet3, curY, colNet3, curY + netRowH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`** ${config.netBillLabel}**`, margin + 2, curY + 5);
  if (netLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(netLines.join('   '), margin + 2, curY + 9);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(config.totalLabel, colNet2 + 2, curY + 5);
  doc.setFontSize(11);
  doc.text(formatBillAmount(invoice.total_amount), colNet3 + wAmt / 2, curY + 5.2, { align: 'center' });
  curY += netRowH;

  // Tax Summary Block (Rows 9-11)
  const wWords = contentW * (4844 / 10970);
  const wTaxVal = contentW * (1746 / 10970);
  const wCRate = contentW * (1106 / 10970);
  const wCAmt = contentW * (1129 / 10970);
  const wSRate = contentW * (988 / 10970);
  const wSAmt = contentW - wWords - wTaxVal - wCRate - wCAmt - wSRate;

  const taxTopH = 7;
  const taxSubH = 6;
  const taxValH = 11;
  const taxTotalH = taxTopH + taxSubH + taxValH;

  doc.rect(margin, curY, contentW, taxTotalH);
  const xTaxVal = margin + wWords;
  const xCRate = xTaxVal + wTaxVal;
  const xCAmt = xCRate + wCRate;
  const xSRate = xCAmt + wCAmt;
  const xSAmt = xSRate + wSRate;

  doc.line(xTaxVal, curY, xTaxVal, curY + taxTotalH);
  doc.line(xCRate, curY, xCRate, curY + taxTotalH);
  doc.line(xSRate, curY, xSRate, curY + taxTotalH);
  doc.line(xCAmt, curY + taxTopH, xCAmt, curY + taxTotalH);
  doc.line(xSAmt, curY + taxTopH, xSAmt, curY + taxTotalH);

  doc.line(xCRate, curY + taxTopH, margin + contentW, curY + taxTopH);
  doc.line(margin, curY + taxTopH + taxSubH, margin + contentW, curY + taxTopH + taxSubH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('TAXABLE', xTaxVal + 2, curY + 4.5);
  doc.text('VALUE', xTaxVal + 2, curY + 9);
  doc.text(invoice.tax_mode === 'igst' ? 'IGST RATE' : config.centralRateLabel, xCRate + 2, curY + 4.5);
  doc.text(invoice.tax_mode === 'igst' ? '-' : config.stateTaxLabel, xSRate + 2, curY + 4.5);

  doc.text(config.centralAmountLabel, xCAmt + 2, curY + taxTopH + 4.2);
  doc.text(config.stateRateLabel, xSRate + 2, curY + taxTopH + 4.2);
  doc.text(config.stateAmountLabel, xSAmt + 2, curY + taxTopH + 4.2);

  // Amount in words inside Row 11 left cell
  const valRowY = curY + taxTopH + taxSubH;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Amount in Words:', margin + 2, valRowY + 3.8);
  doc.setFont('helvetica', 'normal');
  const wordsWrapped = doc.splitTextToSize(invoice.amount_in_words || '', wWords - 4);
  doc.text(wordsWrapped, margin + 2, valRowY + 7.4);

  if (config.showTaxSummary && invoice.tax_mode !== 'none' && invoice.gst_total > 0) {
    doc.setFontSize(8.5);
    doc.text(formatBillAmount(invoice.taxable_value), xTaxVal + wTaxVal / 2, valRowY + 6.5, { align: 'center' });
    if (invoice.tax_mode === 'cgst_sgst') {
      const pct =
        invoice.taxable_value > 0
          ? ((invoice.cgst_amount / invoice.taxable_value) * 100).toFixed(1).replace(/\.0$/, '')
          : '0';
      doc.text(`${pct}%`, xCRate + wCRate / 2, valRowY + 6.5, { align: 'center' });
      doc.text(formatBillAmount(invoice.cgst_amount), xCAmt + wCAmt / 2, valRowY + 6.5, { align: 'center' });
      doc.text(`${pct}%`, xSRate + wSRate / 2, valRowY + 6.5, { align: 'center' });
      doc.text(formatBillAmount(invoice.sgst_amount), xSAmt + wSAmt / 2, valRowY + 6.5, { align: 'center' });
    } else {
      const pct =
        invoice.taxable_value > 0
          ? ((invoice.igst_amount / invoice.taxable_value) * 100).toFixed(1).replace(/\.0$/, '')
          : '0';
      doc.text(`${pct}%`, xCRate + wCRate / 2, valRowY + 6.5, { align: 'center' });
      doc.text(formatBillAmount(invoice.igst_amount), xCAmt + wCAmt / 2, valRowY + 6.5, { align: 'center' });
    }
  }
  curY += taxTotalH;

  // Bank Details Row (Row 12)
  const bankH = 7;
  doc.rect(margin, curY, contentW, bankH);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  const bankStr = invoice.bank_details || businessProfile.bank_details || config.bankDetailsText || '';
  const upiStr = businessProfile.upi_id ? ` | UPI: ${businessProfile.upi_id}` : '';
  const bankLine = config.showBankDetails
    ? `${config.bankDetailsLabel} ${bankStr}${upiStr}`.trim()
    : '';
  doc.text(bankLine, margin + 2, curY + 4.7, { maxWidth: contentW - 4 });
  curY += bankH;

  // Terms & Conditions + Signature Row (Row 13)
  const termsH = 22;
  const wTerms = contentW * (7207 / 10970);
  const wSign = contentW - wTerms;
  doc.rect(margin, curY, contentW, termsH);
  doc.line(margin + wTerms, curY, margin + wTerms, curY + termsH);

  if (config.showTerms) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(config.termsHeading, margin + 2, curY + 5);
    const hw = doc.getTextWidth(config.termsHeading);
    doc.line(margin + 2, curY + 5.7, margin + 2 + hw, curY + 5.7);

    const terms =
      invoice.terms && invoice.terms.length > 0
        ? invoice.terms
        : [
            { label: config.term1Label, text: businessProfile.default_payment_terms || config.term1Text },
            { label: config.term2Label, text: businessProfile.default_warranty_terms || config.term2Text },
          ];
    let ty = curY + 10.5;
    terms.slice(0, 3).forEach((t) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const lbl = `${t.label} `;
      doc.text(lbl, margin + 2, ty);
      const lw = doc.getTextWidth(lbl);
      doc.setFont('helvetica', 'normal');
      doc.text(t.text || '', margin + 2 + lw, ty, { maxWidth: wTerms - lw - 4 });
      ty += 5;
    });
  }

  // Signature block
  const sigX = margin + wTerms;
  if (businessProfile.signature_data_url) {
    try {
      doc.addImage(businessProfile.signature_data_url, 'PNG', sigX + wSign / 2 - 14, curY + 2, 28, 12);
    } catch {
      // Ignore
    }
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(22);
  doc.text(
    businessProfile.signature_name || config.signatureName || 'Mitesh',
    sigX + wSign / 2,
    curY + (businessProfile.signature_data_url ? 19 : 14),
    { align: 'center' }
  );

  return doc.output('blob');
}

export function getInvoicePdfFilename(invoiceNumber: string): string {
  const safe = String(invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]+/g, '-');
  return `Live-Security-System-Invoice-${safe}.pdf`;
}
