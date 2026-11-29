import QRCode from 'qrcode';
import type { BusinessSettings, Order } from '../types';

export function buildUpiPaymentUri(settings: BusinessSettings, order: Order): string {
  const pa = (settings.upiId || '').trim();
  const pn = (settings.upiPayeeName || settings.restaurantName || 'Restaurant').trim();
  const am = order.totalAmount.toFixed(2);
  const tn = `${order.orderNumber} ${order.tableLabel}`.trim();

  const params = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn,
  });

  return `upi://pay?${params.toString()}`;
}

export async function generateQrDataUrl(text: string, width = 280): Promise<string> {
  return QRCode.toDataURL(text, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });
}
