import type { BusinessSettings, Order } from '../types';

// Common BLE GATT Service & Characteristic UUIDs used by 58mm/80mm Bluetooth thermal printers
const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
];

export interface BluetoothPrinterConnection {
  deviceName: string;
  writeBytes: (bytes: Uint8Array) => Promise<void>;
  disconnect: () => void;
}

interface BleDevice {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<Array<{
        getCharacteristics: () => Promise<Array<{
          properties: { write: boolean; writeWithoutResponse: boolean };
          writeValue?: (val: BufferSource) => Promise<void>;
          writeValueWithoutResponse?: (val: BufferSource) => Promise<void>;
          writeValueWithResponse?: (val: BufferSource) => Promise<void>;
        }>>;
      }>>;
    }>;
    disconnect: () => void;
  };
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

export async function connectBluetoothThermalPrinter(): Promise<BluetoothPrinterConnection> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Web Bluetooth is not available on this browser. Use Chrome on Android Tablet, or use RawBT / Browser Print.'
    );
  }

  const ble = (navigator as unknown as {
    bluetooth: {
      requestDevice: (opts: {
        acceptAllDevices?: boolean;
        optionalServices?: string[];
      }) => Promise<BleDevice>;
    };
  }).bluetooth;

  const device = await ble.requestDevice({
    acceptAllDevices: true,
    optionalServices: PRINTER_SERVICE_UUIDS,
  });

  if (!device.gatt) {
    throw new Error('Selected device does not expose Bluetooth GATT.');
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  let writableChar: {
    properties: { write: boolean; writeWithoutResponse: boolean };
    writeValue?: (val: BufferSource) => Promise<void>;
    writeValueWithoutResponse?: (val: BufferSource) => Promise<void>;
    writeValueWithResponse?: (val: BufferSource) => Promise<void>;
  } | null = null;

  for (const service of services) {
    try {
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties.writeWithoutResponse || ch.properties.write) {
          writableChar = ch;
          break;
        }
      }
      if (writableChar) break;
    } catch {
      // Try next service
    }
  }

  if (!writableChar) {
    device.gatt.disconnect();
    throw new Error(
      'Connected to device, but no thermal print characteristic was found. Try RawBT mode for Classic SPP Bluetooth printers.'
    );
  }

  const targetChar = writableChar;

  const writeBytes = async (bytes: Uint8Array): Promise<void> => {
    const chunkSize = 20;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const slice = bytes.slice(offset, offset + chunkSize);
      if (targetChar.properties.writeWithoutResponse && targetChar.writeValueWithoutResponse) {
        await targetChar.writeValueWithoutResponse(slice);
      } else if (targetChar.writeValueWithResponse) {
        await targetChar.writeValueWithResponse(slice);
      } else if (targetChar.writeValue) {
        await targetChar.writeValue(slice);
      }
      await new Promise((r) => setTimeout(r, 14));
    }
  };

  return {
    deviceName: device.name || 'Bluetooth Printer',
    writeBytes,
    disconnect: () => {
      if (device.gatt?.connected) {
        device.gatt.disconnect();
      }
    },
  };
}

// ESC/POS Helpers
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function textToAsciiBytes(str: string): number[] {
  const clean = str
    .replace(/₹/g, 'Rs.')
    .replace(/[^\x20-\x7E\n]/g, ' ');
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    out.push(clean.charCodeAt(i));
  }
  return out;
}

function padLine(left: string, right: string, width: number): string {
  const cleanLeft = left.replace(/₹/g, 'Rs.');
  const cleanRight = right.replace(/₹/g, 'Rs.');
  const maxLeft = Math.max(4, width - cleanRight.length - 1);
  const trimmedLeft =
    cleanLeft.length > maxLeft ? cleanLeft.slice(0, maxLeft - 1) + '.' : cleanLeft;
  const spaces = Math.max(1, width - trimmedLeft.length - cleanRight.length);
  return trimmedLeft + ' '.repeat(spaces) + cleanRight;
}

function wrapText(text: string, width: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= width) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildKotEscPosBytes(
  order: Order,
  settings: BusinessSettings,
  isTest = false
): Uint8Array {
  const cols = settings.printerPaperWidth === '80mm' ? 48 : 32;
  const divider = '-'.repeat(cols);
  const bytes: number[] = [];

  const push = (...vals: number[]) => bytes.push(...vals);
  const line = (txt = '') => {
    push(...textToAsciiBytes(txt), LF);
  };

  // Init
  push(ESC, 0x40);
  // Center align + Bold
  push(ESC, 0x61, 0x01);
  push(ESC, 0x45, 0x01);
  line(settings.restaurantName.toUpperCase());
  push(ESC, 0x45, 0x00);
  line(isTest ? '*** TEST KOT PRINT ***' : 'KITCHEN ORDER TICKET (KOT)');

  // Large Table Number
  push(GS, 0x21, 0x11); // 2x width, 2x height
  push(ESC, 0x45, 0x01);
  line(order.tableLabel.toUpperCase());
  push(GS, 0x21, 0x00);
  push(ESC, 0x45, 0x00);

  // Left align
  push(ESC, 0x61, 0x00);
  line(divider);
  line(padLine(`Order: ${order.orderNumber}`, new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), cols));
  line(`Guest: ${order.customerName}`);
  line(divider);

  // Items
  push(ESC, 0x45, 0x01);
  line(padLine('ITEM', 'QTY', cols));
  push(ESC, 0x45, 0x00);
  line(divider);

  for (const item of order.items) {
    const qtyStr = `x${item.quantity}`;
    const tag = item.isVeg ? '[V]' : '[N]';
    line(padLine(`${tag} ${item.name}`, qtyStr, cols));
    if (item.note) {
      for (const noteLine of wrapText(`  Note: ${item.note}`, cols)) {
        line(noteLine);
      }
    }
  }

  if (order.customerNote) {
    line(divider);
    push(ESC, 0x45, 0x01);
    for (const noteLine of wrapText(`ORDER NOTE: ${order.customerNote}`, cols)) {
      line(noteLine);
    }
    push(ESC, 0x45, 0x00);
  }

  line(divider);
  push(ESC, 0x61, 0x01);
  line(`Printed: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  push(LF, LF, LF, LF);
  // Partial cut (if printer supports cutter)
  push(GS, 0x56, 0x01);

  return new Uint8Array(bytes);
}

export function buildCustomerBillEscPosBytes(
  order: Order,
  settings: BusinessSettings
): Uint8Array {
  const cols = settings.printerPaperWidth === '80mm' ? 48 : 32;
  const divider = '-'.repeat(cols);
  const cur = settings.currencySymbol === '₹' ? 'Rs.' : settings.currencySymbol;
  const bytes: number[] = [];

  const push = (...vals: number[]) => bytes.push(...vals);
  const line = (txt = '') => {
    push(...textToAsciiBytes(txt), LF);
  };

  push(ESC, 0x40);
  push(ESC, 0x61, 0x01);
  push(ESC, 0x45, 0x01);
  line(settings.restaurantName.toUpperCase());
  push(ESC, 0x45, 0x00);
  if (settings.address) {
    for (const l of wrapText(settings.address, cols)) line(l);
  }
  if (settings.phone) line(`Tel: ${settings.phone}`);
  if (settings.gstNumber) line(`GSTIN: ${settings.gstNumber}`);

  push(ESC, 0x61, 0x00);
  line(divider);
  line(padLine(`Bill: ${order.orderNumber}`, order.tableLabel, cols));
  line(padLine(`Guest: ${order.customerName}`, new Date(order.createdAt).toLocaleDateString(), cols));
  line(divider);
  line(padLine('ITEM x QTY', 'AMT', cols));
  line(divider);

  for (const item of order.items) {
    const left = `${item.name} x${item.quantity}`;
    const right = `${cur}${(item.price * item.quantity).toFixed(0)}`;
    line(padLine(left, right, cols));
  }

  line(divider);
  line(padLine('Subtotal', `${cur}${order.subtotal.toFixed(2)}`, cols));
  if (order.taxAmount > 0) {
    line(padLine(`Tax (${settings.taxRatePercent}%)`, `${cur}${order.taxAmount.toFixed(2)}`, cols));
  }
  push(ESC, 0x45, 0x01);
  line(padLine('TOTAL', `${cur}${order.totalAmount.toFixed(2)}`, cols));
  push(ESC, 0x45, 0x00);
  line(divider);
  line(
    padLine(
      'Payment:',
      order.paymentStatus === 'paid'
        ? `PAID (${(order.paymentMethod || 'cash').toUpperCase()})`
        : 'UNPAID',
      cols
    )
  );
  line(divider);

  if (settings.receiptFooter) {
    push(ESC, 0x61, 0x01);
    for (const l of wrapText(settings.receiptFooter, cols)) line(l);
  }
  push(LF, LF, LF, LF);
  push(GS, 0x56, 0x01);

  return new Uint8Array(bytes);
}

export function launchRawBtPrint(bytes: Uint8Array): void {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  const link = document.createElement('a');
  link.href = `rawbt:base64,${base64}`;
  link.click();
}
