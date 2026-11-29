import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  CheckCircle2,
  ChefHat,
  Flame,
  LogOut,
  Printer,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AuthSession, BusinessSettings, Order } from '../types';
import { apiFetch, connectRealtimeSocket } from '../utils/api';
import { playKitchenTicketAlert, unlockAudio } from '../utils/sound';
import {
  buildKotEscPosBytes,
  connectBluetoothThermalPrinter,
  isWebBluetoothSupported,
  launchRawBtPrint,
  type BluetoothPrinterConnection,
} from '../utils/thermalPrinter';
import { ThermalReceiptView } from './ThermalReceiptView';

interface KitchenTabletViewProps {
  session: AuthSession;
  onLogout: () => void;
  onBackToLauncher: () => void;
}

export function KitchenTabletView({
  session,
  onLogout,
  onBackToLauncher,
}: KitchenTabletViewProps) {
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoPrint, setAutoPrint] = useState(true);
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>('58mm');
  const [btPrinter, setBtPrinter] = useState<BluetoothPrinterConnection | null>(null);
  const [printerNotice, setPrinterNotice] = useState<string>('');
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);

  const btPrinterRef = useRef<BluetoothPrinterConnection | null>(null);
  const autoPrintRef = useRef(autoPrint);
  const soundEnabledRef = useRef(soundEnabled);
  const settingsRef = useRef<BusinessSettings | null>(null);
  const printedOrderIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    btPrinterRef.current = btPrinter;
  }, [btPrinter]);

  useEffect(() => {
    autoPrintRef.current = autoPrint;
  }, [autoPrint]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const markKotPrinted = useCallback(
    async (orderId: string) => {
      try {
        const updated = await apiFetch<Order>(
          `/api/orders/${orderId}/kot-printed`,
          { method: 'POST' },
          session.token
        );
        setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      } catch {
        // Non-blocking
      }
    },
    [session.token]
  );

  const autoPrintTicketIfEnabled = useCallback(
    async (order: Order) => {
      if (printedOrderIdsRef.current.has(order.id)) return;
      printedOrderIdsRef.current.add(order.id);

      const printer = btPrinterRef.current;
      const currentSettings = settingsRef.current;
      if (!printer || !autoPrintRef.current || !currentSettings) return;

      try {
        const bytes = buildKotEscPosBytes(order, {
          ...currentSettings,
          printerPaperWidth: paperWidth,
        });
        await printer.writeBytes(bytes);
        await markKotPrinted(order.id);
        setPrinterNotice(`Auto-printed KOT for ${order.tableLabel} (${order.orderNumber})`);
      } catch (err) {
        setPrinterNotice(
          err instanceof Error ? `Print error: ${err.message}` : 'Bluetooth print failed.'
        );
      }
    },
    [markKotPrinted, paperWidth]
  );

  useEffect(() => {
    let active = true;
    apiFetch<{ settings: BusinessSettings; orders: Order[] }>(
      '/api/kitchen/bootstrap',
      {},
      session.token
    )
      .then((data) => {
        if (!active) return;
        setSettings(data.settings);
        setPaperWidth(data.settings.printerPaperWidth);
        setAutoPrint(data.settings.autoPrintOnKitchenReceive);
        setOrders(data.orders);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const disconnect = connectRealtimeSocket(
      { role: 'kitchen', token: session.token },
      (ev) => {
        if (ev.type === 'settings:updated') {
          setSettings(ev.payload);
          setPaperWidth(ev.payload.printerPaperWidth);
        } else if (ev.type === 'order:updated') {
          const incoming = ev.payload;
          setOrders((prev) => {
            const isKitchenActive = ['sent_to_kitchen', 'preparing', 'ready'].includes(
              incoming.status
            );
            const existed = prev.find((o) => o.id === incoming.id);

            if (!isKitchenActive) {
              return prev.filter((o) => o.id !== incoming.id);
            }

            if (!existed && incoming.status === 'sent_to_kitchen') {
              if (soundEnabledRef.current) {
                playKitchenTicketAlert();
              }
              void autoPrintTicketIfEnabled(incoming);
              return [incoming, ...prev];
            }

            if (
              existed &&
              existed.status !== 'sent_to_kitchen' &&
              incoming.status === 'sent_to_kitchen'
            ) {
              if (soundEnabledRef.current) {
                playKitchenTicketAlert();
              }
              void autoPrintTicketIfEnabled(incoming);
            }

            if (!existed) return [incoming, ...prev];
            return prev.map((o) => (o.id === incoming.id ? incoming : o));
          });
        }
      },
      setWsConnected
    );

    return () => {
      active = false;
      disconnect();
      btPrinterRef.current?.disconnect();
    };
  }, [session.token, autoPrintTicketIfEnabled]);

  const handleConnectPrinter = async () => {
    unlockAudio();
    setPrinterNotice('');
    try {
      const conn = await connectBluetoothThermalPrinter();
      setBtPrinter(conn);
      setPrinterNotice(`Connected to ${conn.deviceName} (${paperWidth} auto-print ready)`);
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'Unable to pair Bluetooth printer.');
    }
  };

  const handleDisconnectPrinter = () => {
    btPrinter?.disconnect();
    setBtPrinter(null);
    setPrinterNotice('Bluetooth printer disconnected.');
  };

  const handleTestPrint = async () => {
    if (!settings) return;
    const dummyOrder: Order = {
      id: 'test-kot',
      orderNumber: 'TEST-001',
      tableCode: 'T1',
      tableLabel: 'Table 1',
      customerName: 'Kitchen Check',
      customerNote: 'Printer alignment test',
      items: [
        { menuItemId: '1', name: 'Paneer Tikka Platter', price: 260, quantity: 2, isVeg: true },
        { menuItemId: '2', name: 'Garlic Naan', price: 60, quantity: 3, isVeg: true },
      ],
      subtotal: 700,
      taxAmount: 35,
      totalAmount: 735,
      status: 'sent_to_kitchen',
      paymentStatus: 'unpaid',
      paymentMethod: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      kotPrintedCount: 0,
    };

    const bytes = buildKotEscPosBytes(
      dummyOrder,
      { ...settings, printerPaperWidth: paperWidth },
      true
    );

    if (btPrinter) {
      try {
        await btPrinter.writeBytes(bytes);
        setPrinterNotice(`Test KOT sent to ${btPrinter.deviceName}.`);
      } catch (err) {
        setPrinterNotice(err instanceof Error ? err.message : 'Test print failed.');
      }
    } else {
      setPreviewOrder(dummyOrder);
    }
  };

  const handleDirectPrintOrder = async (order: Order) => {
    if (!settings) return;
    const bytes = buildKotEscPosBytes(order, {
      ...settings,
      printerPaperWidth: paperWidth,
    });
    if (btPrinter) {
      try {
        await btPrinter.writeBytes(bytes);
        await markKotPrinted(order.id);
        setPrinterNotice(`Printed KOT for ${order.tableLabel}`);
      } catch (err) {
        setPrinterNotice(err instanceof Error ? err.message : 'Bluetooth print failed.');
      }
    } else {
      setPreviewOrder(order);
    }
  };

  const handleStatusChange = async (orderId: string, status: Order['status']) => {
    unlockAudio();
    try {
      const updated = await apiFetch<Order>(
        `/api/orders/${orderId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
        session.token
      );
      setOrders((prev) =>
        ['sent_to_kitchen', 'preparing', 'ready'].includes(updated.status)
          ? prev.map((o) => (o.id === updated.id ? updated : o))
          : prev.filter((o) => o.id !== updated.id)
      );
    } catch (err) {
      setPrinterNotice(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const sortedOrders = useMemo(() => {
    const priority: Record<string, number> = {
      sent_to_kitchen: 0,
      preparing: 1,
      ready: 2,
    };
    return [...orders].sort(
      (a, b) =>
        (priority[a.status] ?? 9) - (priority[b.status] ?? 9) ||
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [orders]);

  if (loading || !settings) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <p className="text-sm text-slate-400">Loading Kitchen Tablet Display...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Kitchen Command Top Bar */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display font-bold text-lg text-white leading-tight">
                {settings.restaurantName} · Kitchen Display
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                  />
                  {wsConnected ? 'Live Sync Active' : 'Reconnecting...'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium text-slate-300">
                  {sortedOrders.length} Active Tickets
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Thermal paper width"
              value={paperWidth}
              onChange={(e) => setPaperWidth(e.target.value === '80mm' ? '80mm' : '58mm')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-xs font-mono font-semibold text-white"
            >
              <option value="58mm">58mm Roll</option>
              <option value="80mm">80mm Roll</option>
            </select>

            <button
              type="button"
              onClick={() => setAutoPrint((v) => !v)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                autoPrint
                  ? 'bg-emerald-950/60 border-emerald-600 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              Auto-Print: {autoPrint ? 'ON' : 'OFF'}
            </button>

            {btPrinter ? (
              <button
                type="button"
                onClick={handleDisconnectPrinter}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <BluetoothConnected className="w-4 h-4" />
                {btPrinter.deviceName}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectPrinter}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <Bluetooth className="w-4 h-4" />
                Pair Bluetooth Printer
              </button>
            )}

            <button
              type="button"
              onClick={handleTestPrint}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Printer className="w-4 h-4" />
              Test KOT
            </button>

            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setSoundEnabled((s) => !s);
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
              aria-label="Toggle kitchen chime"
              title="Toggle kitchen chime"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onBackToLauncher}
              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Roles
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Lock kitchen screen"
              title="Lock kitchen screen"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Printer Status & Android Hardware Hint */}
      <div className="bg-slate-900/60 border-b border-slate-800 px-4 sm:px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div>
            {printerNotice ? (
              <span className="text-emerald-300 font-medium">{printerNotice}</span>
            ) : (
              <span>
                {isWebBluetoothSupported()
                  ? 'Android Chrome ready: Pair your 58mm/80mm BLE printer above for automatic KOT printing, or use RawBT for Classic SPP printers.'
                  : 'Use Chrome on Android Tablet for direct Bluetooth pairing, or tap RawBT / System Print on any ticket.'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Kitchen Ticket Grid */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6">
        {sortedOrders.length === 0 ? (
          <div className="h-full min-h-[55vh] flex flex-col items-center justify-center text-center border border-dashed border-slate-800 rounded-2xl p-8">
            <ChefHat className="w-12 h-12 text-slate-600 mb-3" />
            <h2 className="font-display font-semibold text-xl text-slate-200">
              Kitchen Queue is Clear
            </h2>
            <p className="text-sm text-slate-400 max-w-md mt-1">
              When the Owner sends an order from the counter, it will appear here instantly with the table number and auto-print on your paired thermal printer.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-start">
            {sortedOrders.map((order) => {
              const isNew = order.status === 'sent_to_kitchen';
              const isPreparing = order.status === 'preparing';
              const isReady = order.status === 'ready';

              return (
                <article
                  key={order.id}
                  className={`rounded-2xl border p-5 flex flex-col justify-between transition-colors ${
                    isNew
                      ? 'bg-slate-900 border-orange-500'
                      : isPreparing
                      ? 'bg-slate-900 border-amber-500/70'
                      : 'bg-slate-900 border-emerald-600/70'
                  }`}
                >
                  <div>
                    {/* Ticket Header */}
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                      <div>
                        <div className="font-display font-extrabold text-2xl text-white tracking-tight">
                          {order.tableLabel}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span className="font-mono font-semibold text-slate-200">
                            {order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{order.customerName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(order.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-bold uppercase tracking-wide ${
                            isNew
                              ? 'text-orange-400'
                              : isPreparing
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {isNew ? 'New KOT' : isPreparing ? 'Preparing' : 'Ready'}
                        </div>
                        {order.kotPrintedCount > 0 && (
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                            Printed x{order.kotPrintedCount}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Items */}
                    <ul className="py-4 space-y-3">
                      {order.items.map((item, i) => (
                        <li key={`${item.menuItemId}-${i}`} className="flex items-start gap-3">
                          <span className="min-w-[34px] h-8 rounded-lg bg-slate-800 border border-slate-700 font-mono font-bold text-sm tabular-nums text-white flex items-center justify-center shrink-0">
                            {item.quantity}x
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-100 leading-snug">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {item.isVeg ? 'Veg' : 'Non-Veg'}
                              {item.note ? ` · Note: ${item.note}` : ''}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>

                    {order.customerNote && (
                      <div className="mb-4 p-3 rounded-xl bg-amber-950/50 border border-amber-700/60 text-xs text-amber-200">
                        <span className="font-bold">Special Note:</span> {order.customerNote}
                      </div>
                    )}
                  </div>

                  {/* Kitchen Action Controls */}
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleDirectPrintOrder(order)}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Printer className="w-4 h-4" />
                        {btPrinter ? 'Print BT KOT' : 'KOT Print'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          launchRawBtPrint(
                            buildKotEscPosBytes(order, {
                              ...settings,
                              printerPaperWidth: paperWidth,
                            })
                          );
                          void markKotPrinted(order.id);
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Smartphone className="w-4 h-4" />
                        RawBT
                      </button>
                    </div>

                    {isNew && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order.id, 'preparing')}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Flame className="w-4 h-4" />
                        Start Cooking
                      </button>
                    )}

                    {isPreparing && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order.id, 'ready')}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Mark Order Ready
                      </button>
                    )}

                    {isReady && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order.id, 'served')}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        Handed Over / Served
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {previewOrder && (
        <ThermalReceiptView
          order={previewOrder}
          settings={{ ...settings, printerPaperWidth: paperWidth }}
          mode="kot"
          btPrinter={btPrinter}
          onPrinted={(id) => {
            if (id !== 'test-kot') void markKotPrinted(id);
          }}
          onClose={() => setPreviewOrder(null)}
        />
      )}
    </div>
  );
}
