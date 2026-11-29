import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Utensils,
  X,
} from 'lucide-react';
import type { BusinessSettings, MenuItem, Order, RestaurantTable } from '../types';
import { apiFetch, connectRealtimeSocket } from '../utils/api';
import { buildUpiPaymentUri, generateQrDataUrl } from '../utils/upi';

interface CustomerMenuViewProps {
  tableCode: string;
  onSwitchTable?: (code: string) => void;
  onBackToLauncher?: () => void;
}

interface CartEntry {
  item: MenuItem;
  quantity: number;
  note: string;
}

const STATUS_LABELS: Record<Order['status'], string> = {
  pending_owner: 'Waiting for Counter Confirmation',
  sent_to_kitchen: 'Confirmed · Sent to Kitchen',
  preparing: 'Being Prepared in Kitchen',
  ready: 'Ready to Serve',
  served: 'Served',
  cancelled: 'Cancelled',
};

function OrderUpiQrCard({
  order,
  settings,
}: {
  order: Order;
  settings: BusinessSettings;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const upiUri = useMemo(() => buildUpiPaymentUri(settings, order), [settings, order]);

  useEffect(() => {
    if (!settings.paymentMethods.upi || !settings.upiId || order.paymentStatus === 'paid') {
      return;
    }
    let active = true;
    generateQrDataUrl(upiUri, 220)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [upiUri, settings.paymentMethods.upi, settings.upiId, order.paymentStatus]);

  if (order.paymentStatus === 'paid') {
    return (
      <div className="mt-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-emerald-900">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <div className="text-xs">
          <div className="font-semibold">
            Payment Received ({(order.paymentMethod || 'upi').toUpperCase()})
          </div>
          <div className="text-emerald-700">Thank you for dining at {settings.restaurantName}.</div>
        </div>
      </div>
    );
  }

  const cur = settings.currencySymbol || '₹';

  return (
    <div className="mt-4 pt-4 border-t border-stone-200">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-stone-800">Pay at Your Table</span>
        <span className="font-mono text-sm font-bold tabular-nums text-stone-900">
          {cur}
          {order.totalAmount.toFixed(2)}
        </span>
      </div>

      {settings.paymentMethods.upi && settings.upiId ? (
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`UPI QR for ${order.orderNumber}`}
              className="w-36 h-36 rounded-lg border border-stone-200 bg-white p-1.5 shrink-0"
            />
          ) : (
            <div className="w-36 h-36 rounded-lg border border-stone-200 bg-white flex items-center justify-center shrink-0">
              <QrCode className="w-8 h-8 text-stone-400" />
            </div>
          )}
          <div className="flex-1 text-center sm:text-left">
            <div className="text-sm font-semibold text-stone-900">
              Scan &amp; Pay via GPay, PhonePe, or Paytm
            </div>
            <p className="text-xs text-stone-500 mt-1">
              Amount {cur}
              {order.totalAmount.toFixed(2)} is pre-filled for {settings.upiPayeeName || settings.restaurantName}.
            </p>
            <div className="text-[11px] font-mono text-stone-500 mt-1 break-all">
              UPI ID: {settings.upiId}
            </div>
            <a
              href={upiUri}
              className="mt-3 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Open UPI App
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      ) : (
        <p className="text-xs text-stone-600">
          Pay at the counter via{' '}
          {[
            settings.paymentMethods.cash && 'Cash',
            settings.paymentMethods.card && 'Card',
          ]
            .filter(Boolean)
            .join(' or ') || 'Counter'}
          .
        </p>
      )}
    </div>
  );
}

export function CustomerMenuView({
  tableCode,
  onSwitchTable,
  onBackToLauncher,
}: CustomerMenuViewProps) {
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [tableInfo, setTableInfo] = useState<RestaurantTable | null>(null);
  const [allTables, setAllTables] = useState<RestaurantTable[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wsConnected, setWsConnected] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<Record<string, CartEntry>>({});
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [cartOpen, setCartOpen] = useState(false);
  const [ordersSheetOpen, setOrdersSheetOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{
      settings: BusinessSettings;
      menu: MenuItem[];
      table: RestaurantTable;
      tables: RestaurantTable[];
      orders: Order[];
    }>(`/api/public/bootstrap?table=${encodeURIComponent(tableCode)}`)
      .then((data) => {
        if (!active) return;
        setSettings(data.settings);
        setMenu(data.menu);
        setTableInfo(data.table);
        setAllTables(data.tables);
        setOrders(data.orders);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load menu.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const disconnect = connectRealtimeSocket(
      { role: 'customer', tableCode },
      (ev) => {
        if (ev.type === 'menu:updated') {
          setMenu(ev.payload);
        } else if (ev.type === 'settings:updated') {
          setSettings(ev.payload);
        } else if (ev.type === 'order:created') {
          setOrders((prev) =>
            prev.some((o) => o.id === ev.payload.id) ? prev : [ev.payload, ...prev]
          );
        } else if (ev.type === 'order:updated') {
          setOrders((prev) => {
            const exists = prev.some((o) => o.id === ev.payload.id);
            if (!exists) return [ev.payload, ...prev];
            return prev.map((o) => (o.id === ev.payload.id ? ev.payload : o));
          });
        }
      },
      setWsConnected
    );

    return () => {
      active = false;
      disconnect();
    };
  }, [tableCode]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(menu.map((m) => m.category)));
    return ['All', ...cats];
  }, [menu]);

  const filteredMenu = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menu.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (vegOnly && !item.isVeg) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [menu, selectedCategory, vegOnly, searchQuery]);

  const cartEntries = useMemo(() => Object.values(cart), [cart]);
  const totalCartItems = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.quantity, 0),
    [cartEntries]
  );
  const cartSubtotal = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0),
    [cartEntries]
  );
  const taxRate = settings?.taxRatePercent || 0;
  const cartTax = Math.round((cartSubtotal * taxRate) / 100);
  const cartTotal = cartSubtotal + cartTax;

  const updateCartQuantity = (item: MenuItem, delta: number) => {
    setCart((prev) => {
      const existing = prev[item.id];
      const nextQty = (existing?.quantity || 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      }
      return {
        ...prev,
        [item.id]: {
          item,
          quantity: Math.min(50, nextQty),
          note: existing?.note || '',
        },
      };
    });
  };

  const updateItemNote = (itemId: string, note: string) => {
    setCart((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      return { ...prev, [itemId]: { ...existing, note } };
    });
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartEntries.length === 0) return;
    setSubmitError('');
    setSubmitting(true);

    try {
      const created = await apiFetch<Order>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableCode,
          customerName: customerName.trim() || 'Guest',
          customerNote: customerNote.trim(),
          items: cartEntries.map((entry) => ({
            menuItemId: entry.item.id,
            quantity: entry.quantity,
            note: entry.note.trim(),
          })),
        }),
      });
      setOrders((prev) =>
        prev.some((o) => o.id === created.id) ? prev : [created, ...prev]
      );
      setCart({});
      setCustomerNote('');
      setCartOpen(false);
      setOrdersSheetOpen(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-orange-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-stone-600">Loading menu for {tableCode}...</p>
        </div>
      </div>
    );
  }

  if (error || !settings) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200 rounded-2xl p-6 max-w-sm text-center">
          <p className="text-sm text-red-600 font-medium">{error || 'Unable to load menu.'}</p>
        </div>
      </div>
    );
  }

  const cur = settings.currencySymbol || '₹';
  const unpaidOrdersCount = orders.filter((o) => o.paymentStatus === 'unpaid').length;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 pb-24">
      {/* Compact Header */}
      <header className="bg-white border-b border-stone-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display font-bold text-lg sm:text-2xl text-stone-900 truncate">
              {settings.restaurantName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 mt-0.5">
              <span className="font-semibold text-orange-700">
                {tableInfo?.label || tableCode}
              </span>
              {settings.tagline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[260px] sm:max-w-none">{settings.tagline}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${wsConnected ? 'bg-emerald-600' : 'bg-amber-500'}`}
                />
                {wsConnected ? 'Live' : 'Connecting'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSwitchTable && allTables.length > 0 && (
              <select
                aria-label="Switch table preview"
                value={tableCode}
                onChange={(e) => onSwitchTable(e.target.value)}
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium text-stone-700"
              >
                {allTables.map((t) => (
                  <option key={t.id} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
            {orders.length > 0 && (
              <button
                type="button"
                onClick={() => setOrdersSheetOpen(true)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-900 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Receipt className="w-4 h-4 text-orange-600" />
                Orders ({orders.length})
                {unpaidOrdersCount > 0 ? ` · Pay` : ''}
              </button>
            )}
            {onBackToLauncher && (
              <button
                type="button"
                onClick={onBackToLauncher}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 whitespace-nowrap shrink-0 transition-colors"
              >
                Switch Role
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Active Order Strip if customer placed order */}
        {orders.length > 0 && (
          <div className="bg-white border border-stone-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-stone-500">
                Latest Order · <span className="font-mono font-semibold">{orders[0].orderNumber}</span>
              </div>
              <div className="text-sm font-semibold text-stone-900 mt-0.5">
                {STATUS_LABELS[orders[0].status]}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOrdersSheetOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {orders[0].paymentStatus === 'unpaid' ? 'Track & Pay Bill' : 'View Receipt'}
            </button>
          </div>
        )}

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, beverages..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
            />
          </div>
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              vegOnly
                ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            <span className="w-3 h-3 border border-emerald-700 rounded-[2px] flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-700" />
            </span>
            Pure Veg Only
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat
                  ? 'bg-stone-900 text-white'
                  : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Menu Grid */}
        {filteredMenu.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center">
            <Utensils className="w-8 h-8 text-stone-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-stone-700">No dishes match your filter.</p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('All');
                setVegOnly(false);
                setSearchQuery('');
              }}
              className="mt-3 text-xs font-semibold text-orange-600 hover:underline"
            >
              Reset Menu Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredMenu.map((item) => {
              const qty = cart[item.id]?.quantity || 0;
              const showPhoto = Boolean(item.imageUrl && !brokenImages[item.id]);

              return (
                <article
                  key={item.id}
                  className={`bg-white border border-stone-200 rounded-2xl p-4 flex gap-4 justify-between transition-opacity ${
                    !item.available ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-stone-500">
                        <span
                          className={`w-3.5 h-3.5 border rounded-[3px] flex items-center justify-center shrink-0 ${
                            item.isVeg ? 'border-emerald-700' : 'border-red-700'
                          }`}
                          title={item.isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.isVeg ? 'bg-emerald-700' : 'bg-red-700'
                            }`}
                          />
                        </span>
                        <span>{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {item.prepTimeMins}m
                        </span>
                      </div>
                      <h2 className="font-display font-semibold text-base text-stone-900 mt-1">
                        {item.name}
                      </h2>
                      {item.description && (
                        <p className="text-xs text-stone-500 mt-1 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 mt-4">
                      <span className="font-mono font-bold text-base tabular-nums text-stone-900">
                        {cur}
                        {item.price}
                      </span>

                      {!item.available ? (
                        <span className="text-xs font-medium text-stone-500">Out of stock</span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, 1)}
                          className="min-h-[44px] px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 active:scale-[0.98] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-all"
                        >
                          Add +
                        </button>
                      ) : (
                        <div className="inline-flex items-center rounded-xl border border-orange-600 bg-orange-50 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, -1)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-orange-700 hover:bg-orange-100 transition-colors"
                            aria-label={`Decrease quantity of ${item.name}`}
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="px-2.5 font-mono text-sm font-bold tabular-nums text-orange-900">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item, 1)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-orange-700 hover:bg-orange-100 transition-colors"
                            aria-label={`Increase quantity of ${item.name}`}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {showPhoto ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-28 h-28 sm:w-32 sm:h-32 rounded-xl object-cover bg-stone-100 shrink-0"
                    />
                  ) : (
                    <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-xl bg-stone-100 border border-stone-200 flex flex-col items-center justify-center p-2 text-center shrink-0">
                      <Utensils className="w-6 h-6 text-stone-400 mb-1" />
                      <span className="text-[11px] font-medium text-stone-500 line-clamp-2">
                        {item.category}
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom Cart CTA Bar (compact <= 15% mobile height) */}
      {totalCartItems > 0 && !cartOpen && (
        <div className="fixed bottom-0 left-0 right-0 z-30 p-3 bg-gradient-to-t from-stone-50 via-stone-50 to-transparent">
          <div className="max-w-5xl mx-auto">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white shadow-lg flex items-center justify-between gap-4 transition-colors"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold">
                <ShoppingBag className="w-5 h-5" />
                <span className="tabular-nums">
                  {totalCartItems} {totalCartItems === 1 ? 'item' : 'items'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {cur}
                  {cartTotal}
                </span>
              </div>
              <span className="text-sm font-bold whitespace-nowrap">Review &amp; Order</span>
            </button>
          </div>
        </div>
      )}

      {/* Cart Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-stone-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <div>
                <h2 className="font-display font-bold text-lg text-stone-900">
                  Your Table Order
                </h2>
                <p className="text-xs text-stone-500">
                  {tableInfo?.label || tableCode} · {settings.restaurantName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
                aria-label="Close cart"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="divide-y divide-stone-100">
                {cartEntries.map(({ item, quantity, note }) => (
                  <div key={item.id} className="py-3 first:pt-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-stone-900">{item.name}</div>
                        <div className="text-xs font-mono text-stone-500 tabular-nums">
                          {cur}
                          {item.price} x {quantity} = {cur}
                          {item.price * quantity}
                        </div>
                      </div>
                      <div className="inline-flex items-center rounded-lg border border-stone-300">
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, -1)}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center text-stone-700"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-mono text-xs font-bold tabular-nums">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item, 1)}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center text-stone-700"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => updateItemNote(item.id, e.target.value)}
                      placeholder="Dish note (e.g. less spicy, no onion)"
                      className="mt-2 w-full px-3 py-1.5 rounded-lg border border-stone-200 text-xs focus:outline-none focus:ring-1 focus:ring-orange-600"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-200">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Your Name (optional)
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Rahul"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Kitchen Note (optional)
                  </label>
                  <input
                    type="text"
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="e.g. Serve all together"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {cur}
                    {cartSubtotal.toFixed(2)}
                  </span>
                </div>
                {taxRate > 0 && (
                  <div className="flex justify-between text-stone-600">
                    <span>Tax ({taxRate}%)</span>
                    <span className="font-mono tabular-nums">
                      {cur}
                      {cartTax.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-stone-900 pt-1.5 border-t border-stone-200">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {cur}
                    {cartTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {submitError && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
              >
                {submitting ? 'Sending Order to Counter...' : `Place Order · ${cur}${cartTotal}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Live Order Tracking & Dynamic UPI Pay Drawer */}
      {ordersSheetOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-stone-200 max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <div>
                <h2 className="font-display font-bold text-lg text-stone-900">
                  Table Orders &amp; Payment
                </h2>
                <p className="text-xs text-stone-500">
                  {tableInfo?.label || tableCode} · Live updates automatically
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrdersSheetOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100"
                aria-label="Close orders"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {orders.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">No orders placed yet.</p>
              ) : (
                orders.map((order) => (
                  <div
                    key={order.id}
                    className="border border-stone-200 rounded-2xl p-4 bg-white"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-stone-500">
                          <span className="font-mono font-bold text-stone-900">
                            {order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {new Date(order.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-orange-700 mt-1">
                          {STATUS_LABELS[order.status]}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-base tabular-nums text-stone-900">
                        {cur}
                        {order.totalAmount}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1 text-xs text-stone-700">
                      {order.items.map((item, idx) => (
                        <div key={`${item.menuItemId}-${idx}`} className="flex justify-between">
                          <span>
                            {item.quantity}x {item.name}
                          </span>
                          <span className="font-mono tabular-nums">
                            {cur}
                            {item.price * item.quantity}
                          </span>
                        </div>
                      ))}
                    </div>

                    <OrderUpiQrCard order={order} settings={settings} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
