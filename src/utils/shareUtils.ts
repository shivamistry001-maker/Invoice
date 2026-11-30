export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface WhatsAppShareResult {
  mode: 'native_file_share' | 'fallback_download_and_whatsapp' | 'cancelled';
  filename: string;
}

export async function shareInvoicePdfOnWhatsApp(params: {
  pdfBlob: Blob;
  filename: string;
  customerMobile?: string;
  invoiceNumber: string;
  businessName: string;
}): Promise<WhatsAppShareResult> {
  const message = `Hello, please find attached your invoice from ${params.businessName || 'Live Security System'}.\nThank you for your business.`;
  const file = new File([params.pdfBlob], params.filename, { type: 'application/pdf' });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    try {
      if (nav.canShare({ files: [file] })) {
        await nav.share({
          files: [file],
          title: `Invoice ${params.invoiceNumber}`,
          text: message,
        });
        return { mode: 'native_file_share', filename: params.filename };
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        return { mode: 'cancelled', filename: params.filename };
      }
      // Fall through to download + WhatsApp URL fallback
    }
  }

  // Fallback: download the real PDF first, then open WhatsApp with prefilled text
  triggerBlobDownload(params.pdfBlob, params.filename);

  const digits = String(params.customerMobile || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const encodedMsg = encodeURIComponent(message);
  const waUrl = phone
    ? `https://wa.me/${phone}?text=${encodedMsg}`
    : `https://wa.me/?text=${encodedMsg}`;

  window.open(waUrl, '_blank', 'noopener,noreferrer');
  return { mode: 'fallback_download_and_whatsapp', filename: params.filename };
}
