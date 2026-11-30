import JSZip from 'jszip';
import type { BusinessProfile, Invoice, TemplateConfig } from '../types';
import { formatBillAmount, formatDisplayDate } from './calculations';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

export interface DocxInspectionResult {
  valid: boolean;
  isNativeTemplate: boolean;
  warnings: string[];
  extractedConfig: Partial<TemplateConfig>;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getParagraphText(p: Element): string {
  const ts = p.getElementsByTagNameNS(W_NS, 't');
  let out = '';
  for (let i = 0; i < ts.length; i++) {
    out += ts[i].textContent || '';
  }
  return out;
}

function setCellParagraphs(
  doc: XMLDocument,
  cell: Element,
  lines: Array<{
    text: string;
    bold?: boolean;
    underline?: boolean;
    italic?: boolean;
    center?: boolean;
    right?: boolean;
    sizeHalfPt?: number;
    runs?: Array<{ text: string; bold?: boolean; underline?: boolean; italic?: boolean; sizeHalfPt?: number }>;
  }>
) {
  const tcPr = cell.getElementsByTagNameNS(W_NS, 'tcPr')[0];
  while (cell.firstChild) {
    cell.removeChild(cell.firstChild);
  }
  if (tcPr) {
    cell.appendChild(tcPr);
  }

  const effectiveLines = lines.length > 0 ? lines : [{ text: '' }];
  for (const line of effectiveLines) {
    const p = doc.createElementNS(W_NS, 'w:p');
    const pPr = doc.createElementNS(W_NS, 'w:pPr');
    const spacing = doc.createElementNS(W_NS, 'w:spacing');
    spacing.setAttribute('w:after', '0');
    spacing.setAttribute('w:line', '240');
    spacing.setAttribute('w:lineRule', 'auto');
    pPr.appendChild(spacing);

    if (line.center) {
      const jc = doc.createElementNS(W_NS, 'w:jc');
      jc.setAttribute('w:val', 'center');
      pPr.appendChild(jc);
    } else if (line.right) {
      const jc = doc.createElementNS(W_NS, 'w:jc');
      jc.setAttribute('w:val', 'right');
      pPr.appendChild(jc);
    }
    p.appendChild(pPr);

    const runs = line.runs || [
      {
        text: line.text,
        bold: line.bold,
        underline: line.underline,
        italic: line.italic,
        sizeHalfPt: line.sizeHalfPt,
      },
    ];

    for (const runDef of runs) {
      const r = doc.createElementNS(W_NS, 'w:r');
      const rPr = doc.createElementNS(W_NS, 'w:rPr');
      if (runDef.bold) {
        rPr.appendChild(doc.createElementNS(W_NS, 'w:b'));
        rPr.appendChild(doc.createElementNS(W_NS, 'w:bCs'));
      }
      if (runDef.italic) {
        rPr.appendChild(doc.createElementNS(W_NS, 'w:i'));
        rPr.appendChild(doc.createElementNS(W_NS, 'w:iCs'));
      }
      if (runDef.underline) {
        const u = doc.createElementNS(W_NS, 'w:u');
        u.setAttribute('w:val', 'single');
        rPr.appendChild(u);
      }
      if (runDef.sizeHalfPt) {
        const sz = doc.createElementNS(W_NS, 'w:sz');
        sz.setAttribute('w:val', String(runDef.sizeHalfPt));
        const szCs = doc.createElementNS(W_NS, 'w:szCs');
        szCs.setAttribute('w:val', String(runDef.sizeHalfPt));
        rPr.appendChild(sz);
        rPr.appendChild(szCs);
      }
      if (rPr.childNodes.length > 0) {
        r.appendChild(rPr);
      }
      const t = doc.createElementNS(W_NS, 'w:t');
      t.setAttribute('xml:space', 'preserve');
      t.textContent = runDef.text;
      r.appendChild(t);
      p.appendChild(r);
    }
    cell.appendChild(p);
  }
}

function getDirectRows(tbl: Element): Element[] {
  const rows: Element[] = [];
  for (let i = 0; i < tbl.childNodes.length; i++) {
    const child = tbl.childNodes[i];
    if (child.nodeType === 1 && (child as Element).localName === 'tr') {
      rows.push(child as Element);
    }
  }
  return rows;
}

function getDirectCells(tr: Element): Element[] {
  const cells: Element[] = [];
  for (let i = 0; i < tr.childNodes.length; i++) {
    const child = tr.childNodes[i];
    if (child.nodeType === 1 && (child as Element).localName === 'tc') {
      cells.push(child as Element);
    }
  }
  return cells;
}

function applyShadingToCell(doc: XMLDocument, cell: Element, hex: string) {
  let tcPr = cell.getElementsByTagNameNS(W_NS, 'tcPr')[0];
  if (!tcPr) {
    tcPr = doc.createElementNS(W_NS, 'w:tcPr');
    cell.insertBefore(tcPr, cell.firstChild);
  }
  const existing = tcPr.getElementsByTagNameNS(W_NS, 'shd')[0];
  if (existing) tcPr.removeChild(existing);
  const shd = doc.createElementNS(W_NS, 'w:shd');
  shd.setAttribute('w:val', 'clear');
  shd.setAttribute('w:color', 'auto');
  shd.setAttribute('w:fill', hex.replace('#', ''));
  tcPr.appendChild(shd);
}

function setCellVerticalBorders(
  doc: XMLDocument,
  cell: Element,
  options: { topNone?: boolean; bottomNone?: boolean }
) {
  let tcPr = cell.getElementsByTagNameNS(W_NS, 'tcPr')[0];
  if (!tcPr) {
    tcPr = doc.createElementNS(W_NS, 'w:tcPr');
    cell.insertBefore(tcPr, cell.firstChild);
  }
  const old = tcPr.getElementsByTagNameNS(W_NS, 'tcBorders')[0];
  if (old) tcPr.removeChild(old);
  const borders = doc.createElementNS(W_NS, 'w:tcBorders');
  if (options.topNone) {
    const top = doc.createElementNS(W_NS, 'w:top');
    top.setAttribute('w:val', 'none');
    borders.appendChild(top);
  }
  if (options.bottomNone) {
    const bottom = doc.createElementNS(W_NS, 'w:bottom');
    bottom.setAttribute('w:val', 'none');
    borders.appendChild(bottom);
  }
  tcPr.appendChild(borders);
}

/** Inspect an uploaded or stored DOCX template for structure and unsupported Word features. */
export async function inspectDocxTemplate(base64: string): Promise<DocxInspectionResult> {
  try {
    const zip = await JSZip.loadAsync(base64ToUint8Array(base64));
    const docXmlStr = await zip.file('word/document.xml')?.async('string');
    if (!docXmlStr) {
      return {
        valid: false,
        isNativeTemplate: false,
        warnings: ['Invalid DOCX file: missing word/document.xml'],
        extractedConfig: {},
      };
    }

    const warnings: string[] = [];
    if (zip.file(/vbaProject\.bin/i).length > 0) {
      warnings.push('Contains VBA macros; macros are preserved on download but cannot be edited on mobile.');
    }
    if (zip.file(/word\/charts\//i).length > 0 || zip.file(/word\/diagrams\//i).length > 0) {
      warnings.push('Contains Word Charts/SmartArt; edit those directly in Microsoft Word if needed.');
    }

    const parser = new DOMParser();
    const docXml = parser.parseFromString(docXmlStr, 'application/xml');
    const tbl = docXml.getElementsByTagNameNS(W_NS, 'tbl')[0];
    const rows = tbl ? getDirectRows(tbl) : [];
    const isNative = rows.length >= 14;

    if (!isNative) {
      warnings.push(
        'Custom DOCX layout detected. Text placeholders like {{invoice_number}} and {{customer_company_name}} are supported; complex custom tables are best adjusted in Microsoft Word.'
      );
    }

    const extractedConfig: Partial<TemplateConfig> = {};
    const headerStr = await zip.file('word/header1.xml')?.async('string');
    if (headerStr) {
      const hdrXml = parser.parseFromString(headerStr, 'application/xml');
      const ps = hdrXml.getElementsByTagNameNS(W_NS, 'p');
      if (ps[0]) {
        const text = getParagraphText(ps[0]).trim();
        if (text) extractedConfig.businessName = text;
      }
    }

    return { valid: true, isNativeTemplate: isNative, warnings, extractedConfig };
  } catch (err) {
    return {
      valid: false,
      isNativeTemplate: false,
      warnings: [(err as Error).message || 'Unable to read DOCX file'],
      extractedConfig: {},
    };
  }
}

/** Apply Word Template Editor configuration directly into the stored DOCX XML files. */
export async function applyTemplateConfigToDocx(
  base64: string,
  config: TemplateConfig
): Promise<string> {
  const zip = await JSZip.loadAsync(base64ToUint8Array(base64));
  const parser = new DOMParser();
  const serializer = new XMLSerializer();

  const headerFile = zip.file('word/header1.xml');
  if (headerFile) {
    const hdrXml = parser.parseFromString(await headerFile.async('string'), 'application/xml');
    const hdrCell = hdrXml.getElementsByTagNameNS(W_NS, 'tc')[0];
    if (hdrCell) {
      setCellParagraphs(hdrXml, hdrCell, [
        { text: config.businessName, bold: true, center: true, sizeHalfPt: 24 },
        {
          center: true,
          text: '',
          runs: [
            { text: `${config.addressLabel} `, bold: true },
            { text: config.addressText },
          ],
        },
        {
          center: true,
          text: '',
          runs: [
            { text: `${config.mobileLabel} `, bold: true },
            { text: `${config.mobileText} ` },
            { text: `${config.emailLabel} `, bold: true },
            { text: config.emailText },
          ],
        },
      ]);
      zip.file('word/header1.xml', serializer.serializeToString(hdrXml));
    }
  }

  const docFile = zip.file('word/document.xml');
  if (docFile) {
    const docXml = parser.parseFromString(await docFile.async('string'), 'application/xml');
    const tbl = docXml.getElementsByTagNameNS(W_NS, 'tbl')[0];
    if (tbl) {
      // Update table border color
      const tblBorders = tbl.getElementsByTagNameNS(W_NS, 'tblBorders')[0];
      if (tblBorders && config.borderColorHex) {
        const hex = config.borderColorHex.replace('#', '');
        for (const tag of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']) {
          const el = tblBorders.getElementsByTagNameNS(W_NS, tag)[0];
          if (el) el.setAttribute('w:color', hex === '000000' ? 'auto' : hex);
        }
      }

      const rows = getDirectRows(tbl);
      if (rows.length >= 14) {
        // Row 0: Company/Name, Invoice No, Date
        const r0 = getDirectCells(rows[0]);
        if (r0[0]) {
          setCellParagraphs(docXml, r0[0], [
            {
              text: '',
              runs: [
                { text: config.companyLabel, bold: true, underline: true },
                { text: ' {{customer_company_name}}' },
              ],
            },
            {
              text: '',
              runs: [
                { text: config.contactLabel, bold: true, underline: true },
                { text: ' {{customer_contact_person}}' },
              ],
            },
          ]);
        }
        if (r0[1]) {
          setCellParagraphs(docXml, r0[1], [
            { text: config.invoiceNoLabel },
            { text: '{{invoice_number}}', bold: true },
          ]);
        }
        if (r0[2]) {
          setCellParagraphs(docXml, r0[2], [
            { text: config.dateLabel },
            { text: '{{invoice_date}}' },
          ]);
        }

        const r1 = getDirectCells(rows[1]);
        if (r1[1]) setCellParagraphs(docXml, r1[1], [{ text: config.lrNoLabel }]);

        const r2 = getDirectCells(rows[2]);
        if (r2[1]) setCellParagraphs(docXml, r2[1], [{ text: config.transportLabel }]);

        const r3 = getDirectCells(rows[3]);
        if (r3[1]) setCellParagraphs(docXml, r3[1], [{ text: config.ewayBillLabel }]);

        const r4 = getDirectCells(rows[4]);
        if (r4[1]) setCellParagraphs(docXml, r4[1], [{ text: config.validUptoLabel }]);

        // Row 5: Item Table Header
        const r5 = getDirectCells(rows[5]);
        const headerTexts = [
          config.colSrNo,
          config.colDescription,
          '',
          config.colGst,
          config.colQuantity,
          config.colRate,
          config.colMou,
          config.colAmount,
        ];
        r5.forEach((cell, idx) => {
          applyShadingToCell(docXml, cell, config.headerShadeHex || 'D9D9D9');
          if (headerTexts[idx] !== undefined) {
            setCellParagraphs(docXml, cell, [{ text: headerTexts[idx], bold: true }]);
          }
        });

        // Row 8: Net Bill Amount / Total
        const r8 = getDirectCells(rows[8]);
        if (r8[0]) {
          setCellParagraphs(docXml, r8[0], [
            {
              text: '',
              runs: [
                { text: '** ' },
                { text: config.netBillLabel, bold: true },
                { text: '**', bold: true },
              ],
            },
          ]);
        }
        if (r8[2]) setCellParagraphs(docXml, r8[2], [{ text: config.totalLabel, bold: true }]);

        // Row 9 & 10: Tax headers
        const r9 = getDirectCells(rows[9]);
        if (r9[1]) {
          const parts = config.taxableValueLabel.split(' ');
          setCellParagraphs(
            docXml,
            r9[1],
            parts.map((p) => ({ text: p, bold: true }))
          );
        }
        if (r9[2]) setCellParagraphs(docXml, r9[2], [{ text: config.centralRateLabel, bold: true }]);
        if (r9[3]) setCellParagraphs(docXml, r9[3], [{ text: config.stateTaxLabel, bold: true }]);

        const r10 = getDirectCells(rows[10]);
        if (r10[3]) setCellParagraphs(docXml, r10[3], [{ text: config.centralAmountLabel, bold: true }]);
        if (r10[4]) setCellParagraphs(docXml, r10[4], [{ text: config.stateRateLabel, bold: true }]);
        if (r10[5]) setCellParagraphs(docXml, r10[5], [{ text: config.stateAmountLabel, bold: true }]);

        // Row 12: Bank Details
        const r12 = getDirectCells(rows[12]);
        if (r12[0]) {
          setCellParagraphs(docXml, r12[0], [
            {
              text: `${config.bankDetailsLabel} ${config.bankDetailsText || ''}`.trim(),
            },
          ]);
        }

        // Row 13: Terms & Signature
        const r13 = getDirectCells(rows[13]);
        if (r13[0]) {
          setCellParagraphs(docXml, r13[0], [
            { text: config.termsHeading, bold: true, underline: true },
            {
              text: '',
              runs: [
                { text: `${config.term1Label} `, bold: true },
                { text: config.term1Text },
              ],
            },
            {
              text: '',
              runs: [
                { text: `${config.term2Label} `, bold: true },
                { text: config.term2Text },
              ],
            },
          ]);
        }
        if (r13[1]) {
          setCellParagraphs(docXml, r13[1], [
            { text: config.signatureName, italic: true, center: true, sizeHalfPt: 52 },
          ]);
        }
      }
      zip.file('word/document.xml', serializer.serializeToString(docXml));
    }
  }

  const outBytes = await zip.generateAsync({ type: 'uint8array' });
  return uint8ArrayToBase64(outBytes);
}

/** Generate a genuine, editable DOCX invoice from the stored original Word template. */
export async function generateInvoiceDocx(
  templateBase64: string,
  invoice: Invoice,
  businessProfile: BusinessProfile,
  config: TemplateConfig
): Promise<Blob> {
  const zip = await JSZip.loadAsync(base64ToUint8Array(templateBase64));
  const parser = new DOMParser();
  const serializer = new XMLSerializer();
  const bodySizeHalfPt = Math.round((config.fontSizePt || 11) * 2);

  // 1. Update Header (Live Security System + Business Profile)
  const headerFile = zip.file('word/header1.xml');
  if (headerFile) {
    const hdrXml = parser.parseFromString(await headerFile.async('string'), 'application/xml');
    const hdrCell = hdrXml.getElementsByTagNameNS(W_NS, 'tc')[0];
    if (hdrCell) {
      const headerLines: Parameters<typeof setCellParagraphs>[2] = [
        {
          text: businessProfile.business_name || config.businessName,
          bold: true,
          center: true,
          sizeHalfPt: 24,
        },
        {
          center: true,
          text: '',
          runs: [
            { text: `${config.addressLabel} `, bold: true },
            { text: businessProfile.address || config.addressText },
          ],
        },
        {
          center: true,
          text: '',
          runs: [
            { text: `${config.mobileLabel} `, bold: true },
            { text: `${businessProfile.mobile || config.mobileText} ` },
            { text: `${config.emailLabel} `, bold: true },
            { text: businessProfile.email || config.emailText },
          ],
        },
      ];
      if (businessProfile.gstin) {
        headerLines.push({
          center: true,
          text: '',
          runs: [
            { text: 'GSTIN : ', bold: true },
            { text: businessProfile.gstin },
            ...(businessProfile.pan ? [{ text: `   PAN : ${businessProfile.pan}` }] : []),
          ],
        });
      }
      setCellParagraphs(hdrXml, hdrCell, headerLines);
      zip.file('word/header1.xml', serializer.serializeToString(hdrXml));
    }
  }

  // 2. Update Document Body
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXmlStr = await docFile.async('string');

    // Placeholder support for any custom uploaded template
    const placeholderMap: Record<string, string> = {
      '{{invoice_number}}': invoice.invoice_number,
      '{{invoice_date}}': formatDisplayDate(invoice.invoice_date),
      '{{customer_company_name}}': invoice.customer_company_name,
      '{{customer_contact_person}}': invoice.customer_contact_person,
      '{{customer_mobile}}': invoice.customer_mobile,
      '{{customer_address}}': invoice.customer_address,
      '{{customer_gstin}}': invoice.customer_gstin,
      '{{lr_no}}': invoice.lr_no,
      '{{transport_name}}': invoice.transport_name,
      '{{eway_bill_no}}': invoice.eway_bill_no,
      '{{eway_bill_valid_upto}}': invoice.eway_bill_valid_upto,
      '{{subtotal}}': formatBillAmount(invoice.subtotal),
      '{{total_amount}}': formatBillAmount(invoice.total_amount),
      '{{amount_in_words}}': invoice.amount_in_words,
    };
    for (const [key, val] of Object.entries(placeholderMap)) {
      docXmlStr = docXmlStr.split(key).join(val || '');
    }

    const docXml = parser.parseFromString(docXmlStr, 'application/xml');
    const tbl = docXml.getElementsByTagNameNS(W_NS, 'tbl')[0];
    if (tbl) {
      const rows = getDirectRows(tbl);
      if (rows.length >= 14) {
        // Row 0: Customer Block + Invoice No + Date
        const r0 = getDirectCells(rows[0]);
        if (r0[0]) {
          const custLines: Parameters<typeof setCellParagraphs>[2] = [
            {
              text: '',
              runs: [
                { text: `${config.companyLabel} `, bold: true, underline: true, sizeHalfPt: bodySizeHalfPt },
                { text: invoice.customer_company_name || '', sizeHalfPt: bodySizeHalfPt },
              ],
            },
            {
              text: '',
              runs: [
                { text: `${config.contactLabel} `, bold: true, underline: true, sizeHalfPt: bodySizeHalfPt },
                { text: invoice.customer_contact_person || '', sizeHalfPt: bodySizeHalfPt },
              ],
            },
          ];
          if (invoice.customer_address) {
            custLines.push({
              text: '',
              runs: [
                { text: 'Address : ', bold: true, sizeHalfPt: 20 },
                { text: invoice.customer_address, sizeHalfPt: 20 },
              ],
            });
          }
          if (invoice.customer_mobile) {
            custLines.push({
              text: '',
              runs: [
                { text: 'Mobile : ', bold: true, sizeHalfPt: 20 },
                { text: invoice.customer_mobile, sizeHalfPt: 20 },
              ],
            });
          }
          if (invoice.customer_gstin) {
            custLines.push({
              text: '',
              runs: [
                { text: 'GSTIN : ', bold: true, sizeHalfPt: 20 },
                { text: invoice.customer_gstin, sizeHalfPt: 20 },
              ],
            });
          }
          setCellParagraphs(docXml, r0[0], custLines);
        }
        if (r0[1]) {
          setCellParagraphs(docXml, r0[1], [
            { text: config.invoiceNoLabel, sizeHalfPt: bodySizeHalfPt },
            { text: invoice.invoice_number, bold: true, sizeHalfPt: bodySizeHalfPt },
          ]);
        }
        if (r0[2]) {
          setCellParagraphs(docXml, r0[2], [
            { text: config.dateLabel, sizeHalfPt: bodySizeHalfPt },
            { text: formatDisplayDate(invoice.invoice_date), sizeHalfPt: bodySizeHalfPt },
          ]);
        }

        // Rows 1-4: LR/NO, Transport, E-way Bill, Valid Up to
        const r1 = getDirectCells(rows[1]);
        if (r1[1]) {
          setCellParagraphs(docXml, r1[1], [
            {
              text: config.showLrNo ? `${config.lrNoLabel} ${invoice.lr_no || ''}`.trim() : '',
              sizeHalfPt: bodySizeHalfPt,
            },
          ]);
        }
        const r2 = getDirectCells(rows[2]);
        if (r2[1]) {
          setCellParagraphs(docXml, r2[1], [
            {
              text: config.showTransport
                ? `${config.transportLabel} ${invoice.transport_name || ''}`.trim()
                : '',
              sizeHalfPt: bodySizeHalfPt,
            },
          ]);
        }
        const r3 = getDirectCells(rows[3]);
        if (r3[1]) {
          setCellParagraphs(docXml, r3[1], [
            {
              text: config.showEwayBill
                ? `${config.ewayBillLabel} ${invoice.eway_bill_no || ''}`.trim()
                : '',
              sizeHalfPt: bodySizeHalfPt,
            },
          ]);
        }
        const r4 = getDirectCells(rows[4]);
        if (r4[1]) {
          setCellParagraphs(docXml, r4[1], [
            {
              text: config.showEwayBill
                ? `${config.validUptoLabel} ${invoice.eway_bill_valid_upto || ''}`.trim()
                : '',
              sizeHalfPt: bodySizeHalfPt,
            },
          ]);
        }

        // Row 5: Item Header shading
        const r5 = getDirectCells(rows[5]);
        const headerTexts = [
          config.colSrNo,
          config.colDescription,
          '',
          config.showGstColumn ? config.colGst : '',
          config.colQuantity,
          config.colRate,
          config.showMouColumn ? config.colMou : '',
          config.colAmount,
        ];
        r5.forEach((cell, idx) => {
          applyShadingToCell(docXml, cell, config.headerShadeHex || 'D9D9D9');
          setCellParagraphs(docXml, cell, [{ text: headerTexts[idx] ?? '', bold: true }]);
        });

        // Row 6 (Item Body Row) -> Clone into clean per-item rows + filler row so multi-line descriptions align perfectly!
        const templateItemRow = rows[6];
        const parentTbl = templateItemRow.parentNode!;
        const afterRow = rows[7]; // Subtotal row

        // Strip vMerge from row 7 so standalone rows work cleanly
        const r7Cells = getDirectCells(afterRow);
        r7Cells.forEach((c) => {
          const vm = c.getElementsByTagNameNS(W_NS, 'vMerge')[0];
          if (vm && vm.parentNode) vm.parentNode.removeChild(vm);
        });

        // Set Subtotal in row 7 last cell
        if (r7Cells[7]) {
          setCellParagraphs(docXml, r7Cells[7], [
            { text: formatBillAmount(invoice.subtotal), center: true, sizeHalfPt: bodySizeHalfPt },
          ]);
        }

        // Remove templateItemRow and insert one row per item + filler row
        parentTbl.removeChild(templateItemRow);

        const buildItemRow = (itemValues: string[], rowHeightDxa: number, isFirst: boolean, isLast: boolean) => {
          const rowClone = templateItemRow.cloneNode(true) as Element;
          const trPr = rowClone.getElementsByTagNameNS(W_NS, 'trPr')[0];
          if (trPr) {
            const trH = trPr.getElementsByTagNameNS(W_NS, 'trHeight')[0];
            if (trH) trH.setAttribute('w:val', String(rowHeightDxa));
          }
          const cells = getDirectCells(rowClone);
          cells.forEach((cell, idx) => {
            const vm = cell.getElementsByTagNameNS(W_NS, 'vMerge')[0];
            if (vm && vm.parentNode) vm.parentNode.removeChild(vm);
            setCellVerticalBorders(docXml, cell, {
              topNone: !isFirst,
              bottomNone: !isLast,
            });
            const val = itemValues[idx] || '';
            const lines = val.split('\n').map((l) => ({
              text: l,
              center: idx !== 1,
              sizeHalfPt: bodySizeHalfPt,
            }));
            setCellParagraphs(docXml, cell, lines);
          });
          return rowClone;
        };

        const items = invoice.items || [];
        items.forEach((it, idx) => {
          const gstStr =
            invoice.tax_mode === 'none' || it.tax_treatment !== 'taxable'
              ? it.tax_treatment === 'exempt'
                ? 'Exempt'
                : '-'
              : `${it.gst_rate}%`;
          const qtyStr =
            it.quantity === 0
              ? '-'
              : it.unit && it.unit !== '-'
                ? `${it.quantity} ${it.unit}`
                : String(it.quantity);
          const mouStr = it.unit && it.unit !== '' ? it.unit : '-';
          const rowEl = buildItemRow(
            [
              `${idx + 1}.`,
              it.description,
              '',
              config.showGstColumn ? gstStr : '',
              qtyStr,
              formatBillAmount(it.rate),
              config.showMouColumn ? mouStr : '',
              formatBillAmount(it.taxable_amount),
            ],
            340,
            idx === 0,
            false
          );
          parentTbl.insertBefore(rowEl, afterRow);
        });

        // Add filler space row so the invoice keeps the clean full-page height of the original DOCX
        const remainingHeight = Math.max(800, 5600 - items.length * 360);
        const fillerRow = buildItemRow(
          ['', '', '', '', '', '', '', ''],
          remainingHeight,
          items.length === 0,
          true
        );
        parentTbl.insertBefore(fillerRow, afterRow);

        // Row 8 (now shifted by items.length rows, use original rows array reference!): Net Bill Amount / Total
        const r8 = getDirectCells(rows[8]);
        if (r8[0]) {
          const notesLines: Parameters<typeof setCellParagraphs>[2] = [
            {
              text: '',
              runs: [
                { text: '** ' },
                { text: config.netBillLabel, bold: true },
                { text: '**', bold: true },
              ],
            },
          ];
          if (invoice.discount_amount > 0) {
            notesLines.push({
              text: `Discount: -${formatBillAmount(invoice.discount_amount)}`,
              sizeHalfPt: 18,
            });
          }
          if (invoice.additional_charges > 0) {
            notesLines.push({
              text: `${invoice.additional_charges_label || 'Additional Charges'}: +${formatBillAmount(invoice.additional_charges)}`,
              sizeHalfPt: 18,
            });
          }
          if (invoice.round_off !== 0) {
            notesLines.push({
              text: `Round-off: ${invoice.round_off > 0 ? '+' : ''}${invoice.round_off.toFixed(2)}`,
              sizeHalfPt: 18,
            });
          }
          setCellParagraphs(docXml, r8[0], notesLines);
        }
        if (r8[2]) {
          setCellParagraphs(docXml, r8[2], [{ text: config.totalLabel, bold: true }]);
        }
        if (r8[3]) {
          setCellParagraphs(docXml, r8[3], [
            { text: formatBillAmount(invoice.total_amount), bold: true, center: true, sizeHalfPt: 24 },
          ]);
        }

        // Row 9, 10, 11: Tax Summary Block
        const r9 = getDirectCells(rows[9]);
        if (r9[2]) {
          const label = invoice.tax_mode === 'igst' ? 'IGST RATE' : config.centralRateLabel;
          setCellParagraphs(docXml, r9[2], [{ text: label, bold: true }]);
        }
        if (r9[3]) {
          const label = invoice.tax_mode === 'igst' ? '-' : config.stateTaxLabel;
          setCellParagraphs(docXml, r9[3], [{ text: label, bold: true }]);
        }

        const r11 = getDirectCells(rows[11]);
        if (r11[0]) {
          setCellParagraphs(docXml, r11[0], [
            { text: 'Amount in Words:', bold: true, sizeHalfPt: 18 },
            { text: invoice.amount_in_words || '', sizeHalfPt: 18 },
          ]);
        }
        if (config.showTaxSummary && invoice.tax_mode !== 'none' && invoice.gst_total > 0) {
          if (r11[1]) {
            setCellParagraphs(docXml, r11[1], [
              { text: formatBillAmount(invoice.taxable_value), center: true, sizeHalfPt: 20 },
            ]);
          }
          if (invoice.tax_mode === 'cgst_sgst') {
            const effPct =
              invoice.taxable_value > 0
                ? ((invoice.cgst_amount / invoice.taxable_value) * 100).toFixed(1).replace(/\.0$/, '')
                : '0';
            if (r11[2]) setCellParagraphs(docXml, r11[2], [{ text: `${effPct}%`, center: true, sizeHalfPt: 20 }]);
            if (r11[3]) setCellParagraphs(docXml, r11[3], [{ text: formatBillAmount(invoice.cgst_amount), center: true, sizeHalfPt: 20 }]);
            if (r11[4]) setCellParagraphs(docXml, r11[4], [{ text: `${effPct}%`, center: true, sizeHalfPt: 20 }]);
            if (r11[5]) setCellParagraphs(docXml, r11[5], [{ text: formatBillAmount(invoice.sgst_amount), center: true, sizeHalfPt: 20 }]);
          } else if (invoice.tax_mode === 'igst') {
            const effPct =
              invoice.taxable_value > 0
                ? ((invoice.igst_amount / invoice.taxable_value) * 100).toFixed(1).replace(/\.0$/, '')
                : '0';
            if (r11[2]) setCellParagraphs(docXml, r11[2], [{ text: `${effPct}%`, center: true, sizeHalfPt: 20 }]);
            if (r11[3]) setCellParagraphs(docXml, r11[3], [{ text: formatBillAmount(invoice.igst_amount), center: true, sizeHalfPt: 20 }]);
            if (r11[4]) setCellParagraphs(docXml, r11[4], [{ text: '-', center: true, sizeHalfPt: 20 }]);
            if (r11[5]) setCellParagraphs(docXml, r11[5], [{ text: '-', center: true, sizeHalfPt: 20 }]);
          }
        }

        // Row 12: Bank Details
        const r12 = getDirectCells(rows[12]);
        if (r12[0]) {
          const bankStr = invoice.bank_details || businessProfile.bank_details || config.bankDetailsText || '';
          const upiStr = businessProfile.upi_id ? ` | UPI: ${businessProfile.upi_id}` : '';
          setCellParagraphs(docXml, r12[0], [
            {
              text: config.showBankDetails
                ? `${config.bankDetailsLabel} ${bankStr}${upiStr}`.trim()
                : '',
              sizeHalfPt: 20,
            },
          ]);
        }

        // Row 13: Terms & Conditions + Signature
        const r13 = getDirectCells(rows[13]);
        if (r13[0]) {
          const terms =
            invoice.terms && invoice.terms.length > 0
              ? invoice.terms
              : [
                  { label: config.term1Label, text: businessProfile.default_payment_terms || config.term1Text },
                  { label: config.term2Label, text: businessProfile.default_warranty_terms || config.term2Text },
                ];
          if (config.showTerms) {
            setCellParagraphs(docXml, r13[0], [
              { text: config.termsHeading, bold: true, underline: true, sizeHalfPt: bodySizeHalfPt },
              ...terms.map((t) => ({
                text: '',
                runs: [
                  { text: `${t.label} `, bold: true, sizeHalfPt: 20 },
                  { text: t.text, sizeHalfPt: 20 },
                ],
              })),
            ]);
          } else {
            setCellParagraphs(docXml, r13[0], [{ text: '' }]);
          }
        }
        if (r13[1]) {
          setCellParagraphs(docXml, r13[1], [
            {
              text: businessProfile.signature_name || config.signatureName || 'Mitesh',
              italic: true,
              center: true,
              sizeHalfPt: 52,
            },
          ]);
        }
      }

      zip.file('word/document.xml', serializer.serializeToString(docXml));
    }
  }

  return await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function getInvoiceDocxFilename(invoiceNumber: string): string {
  const safe = String(invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]+/g, '-');
  return `Live-Security-System-Invoice-${safe}.docx`;
}
