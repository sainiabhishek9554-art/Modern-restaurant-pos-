import { Printer, Smartphone, X } from 'lucide-react';
import type { BusinessSettings, Order } from '../types';
import {
  buildCustomerBillEscPosBytes,
  buildKotEscPosBytes,
  launchRawBtPrint,
  type BluetoothPrinterConnection,
} from '../utils/thermalPrinter';

interface ThermalReceiptViewProps {
  order: Order;
  settings: BusinessSettings;
  mode: 'kot' | 'bill';
  btPrinter?: BluetoothPrinterConnection | null;
  onPrinted?: (orderId: string) => void;
  onClose: () => void;
}

export function ThermalReceiptView({
  order,
  settings,
  mode,
  btPrinter,
  onPrinted,
  onClose,
}: ThermalReceiptViewProps) {
  const cur = settings.currencySymbol || '₹';
  const widthClass = settings.printerPaperWidth === '80mm' ? 'max-w-[340px]' : 'max-w-[260px]';

  const getEscPosBytes = () =>
    mode === 'kot'
      ? buildKotEscPosBytes(order, settings)
      : buildCustomerBillEscPosBytes(order, settings);

  const handleBluetoothPrint = async () => {
    if (!btPrinter) return;
    await btPrinter.writeBytes(getEscPosBytes());
    onPrinted?.(order.id);
  };

  const handleRawBtPrint = () => {
    launchRawBtPrint(getEscPosBytes());
    onPrinted?.(order.id);
  };

  const handleBrowserPrint = () => {
    window.print();
    onPrinted?.(order.id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white text-stone-900 rounded-2xl border border-stone-200 w-full max-w-md overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h3 className="font-display font-semibold text-base text-stone-900">
              {mode === 'kot' ? 'Kitchen Order Ticket (KOT)' : 'Customer Tax Receipt'}
            </h3>
            <p className="text-xs text-stone-500">
              {settings.printerPaperWidth} Thermal Format · {order.orderNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors"
            aria-label="Close receipt preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 bg-stone-100 flex justify-center max-h-[60vh] overflow-y-auto">
          <div
            id="thermal-print-area"
            className={`w-full ${widthClass} bg-white text-black p-4 font-mono text-xs border border-stone-300 shadow-sm`}
          >
            <div className="text-center border-b border-dashed border-stone-400 pb-2.5 mb-2.5">
              <div className="font-bold text-sm uppercase tracking-tight">
                {settings.restaurantName}
              </div>
              {mode === 'bill' && settings.address && (
                <div className="text-[11px] text-stone-700 mt-0.5">{settings.address}</div>
              )}
              {mode === 'bill' && settings.phone && (
                <div className="text-[11px] text-stone-700">Tel: {settings.phone}</div>
              )}
              {mode === 'bill' && settings.gstNumber && (
                <div className="text-[11px] text-stone-700">GSTIN: {settings.gstNumber}</div>
              )}
              <div className="mt-2 font-bold text-base border border-black py-1 px-2 inline-block">
                {order.tableLabel.toUpperCase()}
              </div>
              <div className="mt-1 text-[11px] font-semibold">
                {mode === 'kot' ? 'KITCHEN ORDER TICKET' : 'TAX INVOICE'}
              </div>
            </div>

            <div className="flex justify-between text-[11px] mb-1">
              <span>Order: {order.orderNumber}</span>
              <span className="tabular-nums">
                {new Date(order.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <div className="text-[11px] mb-2 border-b border-dashed border-stone-400 pb-2">
              Guest: {order.customerName}
            </div>

            <div className="space-y-1.5 border-b border-dashed border-stone-400 pb-2.5 mb-2.5">
              <div className="flex justify-between font-bold text-[11px]">
                <span>ITEM</span>
                <span>{mode === 'kot' ? 'QTY' : 'AMT'}</span>
              </div>
              {order.items.map((item, i) => (
                <div key={`${item.menuItemId}-${i}`}>
                  <div className="flex justify-between gap-2">
                    <span className="flex-1">
                      {mode === 'kot' ? (item.isVeg ? '[V] ' : '[N] ') : ''}
                      {item.name} {mode === 'bill' ? `x${item.quantity}` : ''}
                    </span>
                    <span className="tabular-nums font-semibold shrink-0">
                      {mode === 'kot'
                        ? `x${item.quantity}`
                        : `${cur}${(item.price * item.quantity).toFixed(0)}`}
                    </span>
                  </div>
                  {item.note && (
                    <div className="text-[10px] text-stone-700 pl-2">Note: {item.note}</div>
                  )}
                </div>
              ))}
            </div>

            {order.customerNote && (
              <div className="border-b border-dashed border-stone-400 pb-2 mb-2 text-[11px] font-bold">
                NOTE: {order.customerNote}
              </div>
            )}

            {mode === 'bill' && (
              <div className="space-y-1 text-[11px] border-b border-dashed border-stone-400 pb-2.5 mb-2.5">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {cur}
                    {order.subtotal.toFixed(2)}
                  </span>
                </div>
                {order.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Tax ({settings.taxRatePercent}%)</span>
                    <span className="tabular-nums">
                      {cur}
                      {order.taxAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-stone-300">
                  <span>TOTAL</span>
                  <span className="tabular-nums">
                    {cur}
                    {order.totalAmount.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between pt-1">
                  <span>Payment</span>
                  <span className="font-semibold">
                    {order.paymentStatus === 'paid'
                      ? `PAID (${(order.paymentMethod || 'cash').toUpperCase()})`
                      : 'UNPAID'}
                  </span>
                </div>
              </div>
            )}

            <div className="text-center text-[10px] text-stone-700">
              {mode === 'bill' && settings.receiptFooter
                ? settings.receiptFooter
                : `Printed ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-stone-200 flex flex-wrap gap-2 justify-end bg-white">
          {btPrinter && (
            <button
              type="button"
              onClick={handleBluetoothPrint}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <Printer className="w-4 h-4" />
              Print via Bluetooth ({btPrinter.deviceName})
            </button>
          )}
          <button
            type="button"
            onClick={handleRawBtPrint}
            className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            Android RawBT
          </button>
          <button
            type="button"
            onClick={handleBrowserPrint}
            className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Printer className="w-4 h-4" />
            System Print
          </button>
        </div>
      </div>
    </div>
  );
}
