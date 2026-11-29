import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChefHat,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings,
  Trash2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AuthSession,
  BusinessSettings,
  MenuItem,
  Order,
  PaymentMethod,
  RestaurantTable,
} from '../types';
import { apiFetch, connectRealtimeSocket } from '../utils/api';
import { playOwnerOrderAlert, unlockAudio } from '../utils/sound';
import { buildUpiPaymentUri, generateQrDataUrl } from '../utils/upi';
import { ThermalReceiptView } from './ThermalReceiptView';

interface OwnerDashboardViewProps {
  session: AuthSession;
  onLogout: () => void;
  onOpenCustomerPreview: (tableCode: string) => void;
  onOpenKitchenMode: () => void;
  onBackToLauncher: () => void;
}

type OwnerTab = 'orders' | 'menu' | 'tables' | 'history' | 'settings';

const PRESET_PHOTOS = [
  { label: 'No Photo (Clean Card)', url: '' },
  { label: 'Paneer Tikka', url: '/src/assets/images/dish_paneer_tikka_1795939388173.jpg' },
  { label: 'Butter Masala & Naan', url: '/src/assets/images/dish_butter_masala_1795939388971.jpg' },
  { label: 'Wood-Fired Pizza', url: '/src/assets/images/dish_woodfired_pizza_1795939389070.jpg' },
  { label: 'Handi Dum Biryani', url: '/src/assets/images/dish_dum_biryani_1795939388958.jpg' },
  { label: 'Iced Cold Coffee', url: '/src/assets/images/dish_cold_coffee_1795939390189.jpg' },
];

const ORDER_STATUS_TEXT: Record<Order['status'], string> = {
  pending_owner: 'Needs Approval',
  sent_to_kitchen: 'In Kitchen Queue',
  preparing: 'Preparing',
  ready: 'Ready to Serve',
  served: 'Served',
  cancelled: 'Cancelled',
};

function UpiCounterModal({
  order,
  settings,
  onMarkPaid,
  onClose,
}: {
  order: Order;
  settings: BusinessSettings;
  onMarkPaid: (orderId: string, method: Exclude<PaymentMethod, null>) => Promise<void>;
  onClose: () => void;
}) {
  const [qrUrl, setQrUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const upiUri = useMemo(() => buildUpiPaymentUri(settings, order), [settings, order]);
  const cur = settings.currencySymbol || '₹';

  useEffect(() => {
    if (!settings.upiId) return;
    let active = true;
    generateQrDataUrl(upiUri, 260)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [upiUri, settings.upiId]);

  const handlePay = async (method: Exclude<PaymentMethod, null>) => {
    setBusy(true);
    try {
      await onMarkPaid(order.id, method);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-stone-200 w-full max-w-md overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h3 className="font-display font-bold text-base text-stone-900">
              Collect Payment · {order.tableLabel}
            </h3>
            <p className="text-xs text-stone-500">
              {order.orderNumber} · {order.customerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 text-center space-y-4">
          <div className="font-mono font-bold text-3xl tabular-nums text-stone-900">
            {cur}
            {order.totalAmount.toFixed(2)}
          </div>

          {settings.paymentMethods.upi && settings.upiId ? (
            <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 inline-flex flex-col items-center">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="Dynamic UPI Payment QR"
                  className="w-52 h-52 rounded-xl bg-white p-2 border border-stone-200"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center">
                  <QrCode className="w-10 h-10 text-stone-400" />
                </div>
              )}
              <p className="text-xs font-medium text-stone-700 mt-3">
                Scan with GPay, PhonePe, or Paytm
              </p>
              <p className="text-[11px] font-mono text-stone-500 mt-0.5">{settings.upiId}</p>
            </div>
          ) : (
            <p className="text-xs text-stone-500">
              Configure a UPI ID in Business Settings to show Dynamic UPI QR codes.
            </p>
          )}

          <div className="pt-2 border-t border-stone-200">
            <div className="text-xs font-medium text-stone-500 mb-2.5">
              Mark Bill as Paid
            </div>
            <div className="grid grid-cols-3 gap-2">
              {settings.paymentMethods.upi && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePay('upi')}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                >
                  UPI Paid
                </button>
              )}
              {settings.paymentMethods.cash && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePay('cash')}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold transition-colors"
                >
                  Cash Paid
                </button>
              )}
              {settings.paymentMethods.card && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePay('card')}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-700 hover:bg-stone-600 text-white text-xs font-semibold transition-colors"
                >
                  Card Paid
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TableQrCard({
  table,
  settings,
  onOpenMenu,
  onDelete,
}: {
  table: RestaurantTable;
  settings: BusinessSettings;
  onOpenMenu: (code: string) => void;
  onDelete: (id: string) => void;
}) {
  const [qrUrl, setQrUrl] = useState('');
  const tableUrl = useMemo(
    () => `${window.location.origin}/?table=${encodeURIComponent(table.code)}`,
    [table.code]
  );

  useEffect(() => {
    let active = true;
    generateQrDataUrl(tableUrl, 240)
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tableUrl]);

  const handleDownloadCard = async () => {
    const dataUrl = await generateQrDataUrl(tableUrl, 520);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 820;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#E7E5E4';
      ctx.lineWidth = 4;
      ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

      ctx.fillStyle = '#1C1917';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(settings.restaurantName, canvas.width / 2, 86);

      ctx.fillStyle = '#C2410C';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(table.label.toUpperCase(), canvas.width / 2, 145);

      ctx.drawImage(img, (canvas.width - 440) / 2, 185, 440, 440);

      ctx.fillStyle = '#1C1917';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('SCAN FOR MENU & ORDER', canvas.width / 2, 680);

      ctx.fillStyle = '#57534E';
      ctx.font = '20px sans-serif';
      ctx.fillText('No app download required', canvas.width / 2, 720);

      ctx.fillStyle = '#A8A29E';
      ctx.font = '16px monospace';
      ctx.fillText(tableUrl, canvas.width / 2, 765);

      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${table.code}-${settings.restaurantName.toLowerCase().replace(/\s+/g, '-')}-qr.png`;
      a.click();
    };
    img.src = dataUrl;
  };

  return (
    <div className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col items-center text-center">
      <div className="w-full flex items-center justify-between mb-3">
        <div className="text-left">
          <div className="font-display font-bold text-base text-stone-900">{table.label}</div>
          <div className="text-xs text-stone-500">
            Code <span className="font-mono font-semibold">{table.code}</span> · {table.seats} Seats
          </div>
        </div>
        <button
          type="button"
          onClick={() => onDelete(table.id)}
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors"
          aria-label={`Delete ${table.label}`}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {qrUrl ? (
        <img
          src={qrUrl}
          alt={`QR code for ${table.label}`}
          className="w-44 h-44 rounded-xl border border-stone-200 p-2 bg-white"
        />
      ) : (
        <div className="w-44 h-44 rounded-xl border border-stone-200 flex items-center justify-center">
          <QrCode className="w-8 h-8 text-stone-400" />
        </div>
      )}

      <p className="text-[11px] font-mono text-stone-500 mt-2.5 break-all line-clamp-1">
        /?table={table.code}
      </p>

      <div className="grid grid-cols-2 gap-2 w-full mt-4">
        <button
          type="button"
          onClick={handleDownloadCard}
          className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Download PNG
        </button>
        <button
          type="button"
          onClick={() => onOpenMenu(table.code)}
          className="min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Test Menu
        </button>
      </div>
    </div>
  );
}

export function OwnerDashboardView({
  session,
  onLogout,
  onOpenCustomerPreview,
  onOpenKitchenMode,
  onBackToLauncher,
}: OwnerDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<OwnerTab>('orders');
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Popup Queue when customer scans QR and places an order
  const [incomingPopupOrder, setIncomingPopupOrder] = useState<Order | null>(null);
  const [upiModalOrder, setUpiModalOrder] = useState<Order | null>(null);
  const [billModalOrder, setBillModalOrder] = useState<Order | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Menu Editor State
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [showMenuForm, setShowMenuForm] = useState(false);
  const [menuForm, setMenuForm] = useState({
    name: '',
    category: 'Main Course',
    price: '',
    description: '',
    isVeg: true,
    available: true,
    imageUrl: '',
    prepTimeMins: '12',
  });

  // Table Creator State
  const [newTableCode, setNewTableCode] = useState('');
  const [newTableLabel, setNewTableLabel] = useState('');
  const [newTableSeats, setNewTableSeats] = useState('4');

  // History Filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<'all' | 'paid' | 'unpaid'>('all');

  // Settings Draft State
  const [settingsDraft, setSettingsDraft] = useState<BusinessSettings | null>(null);
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [newKitchenPin, setNewKitchenPin] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 3500);
  };

  useEffect(() => {
    let active = true;
    apiFetch<{
      settings: BusinessSettings;
      menu: MenuItem[];
      tables: RestaurantTable[];
      orders: Order[];
    }>('/api/owner/bootstrap', {}, session.token)
      .then((data) => {
        if (!active) return;
        setSettings(data.settings);
        setSettingsDraft(data.settings);
        setMenu(data.menu);
        setTables(data.tables);
        setOrders(data.orders);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const disconnect = connectRealtimeSocket(
      { role: 'owner', token: session.token },
      (ev) => {
        if (ev.type === 'order:created') {
          const newOrder = ev.payload;
          setOrders((prev) =>
            prev.some((o) => o.id === newOrder.id) ? prev : [newOrder, ...prev]
          );
          setIncomingPopupOrder(newOrder);
          if (soundEnabledRef.current) {
            playOwnerOrderAlert();
          }
        } else if (ev.type === 'order:updated') {
          const updated = ev.payload;
          setOrders((prev) => {
            const exists = prev.some((o) => o.id === updated.id);
            if (!exists) return [updated, ...prev];
            return prev.map((o) => (o.id === updated.id ? updated : o));
          });
          setIncomingPopupOrder((curr) =>
            curr && curr.id === updated.id && updated.status !== 'pending_owner' ? null : curr
          );
        } else if (ev.type === 'menu:updated') {
          setMenu(ev.payload);
        } else if (ev.type === 'settings:updated') {
          setSettings(ev.payload);
          setSettingsDraft(ev.payload);
        } else if (ev.type === 'tables:updated') {
          setTables(ev.payload);
        }
      },
      setWsConnected
    );

    return () => {
      active = false;
      disconnect();
    };
  }, [session.token]);

  const updateOrderStatus = async (orderId: string, status: Order['status']) => {
    unlockAudio();
    const updated = await apiFetch<Order>(
      `/api/orders/${orderId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      session.token
    );
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    if (incomingPopupOrder?.id === orderId) {
      setIncomingPopupOrder(null);
    }
    if (status === 'sent_to_kitchen') {
      showToast(`Order ${updated.orderNumber} (${updated.tableLabel}) sent to Kitchen Tab!`);
    }
  };

  const markOrderPaid = async (orderId: string, paymentMethod: Exclude<PaymentMethod, null>) => {
    const updated = await apiFetch<Order>(
      `/api/orders/${orderId}/pay`,
      {
        method: 'PATCH',
        body: JSON.stringify({ paymentMethod }),
      },
      session.token
    );
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    showToast(`${updated.orderNumber} marked paid via ${paymentMethod.toUpperCase()}.`);
  };

  const openAddDishForm = () => {
    setEditingItem(null);
    setMenuForm({
      name: '',
      category: 'Main Course',
      price: '',
      description: '',
      isVeg: true,
      available: true,
      imageUrl: '',
      prepTimeMins: '12',
    });
    setShowMenuForm(true);
  };

  const openEditDishForm = (item: MenuItem) => {
    setEditingItem(item);
    setMenuForm({
      name: item.name,
      category: item.category,
      price: String(item.price),
      description: item.description,
      isVeg: item.isVeg,
      available: item.available,
      imageUrl: item.imageUrl || '',
      prepTimeMins: String(item.prepTimeMins),
    });
    setShowMenuForm(true);
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: menuForm.name.trim(),
      category: menuForm.category.trim() || 'Main Course',
      price: Number(menuForm.price),
      description: menuForm.description.trim(),
      isVeg: menuForm.isVeg,
      available: menuForm.available,
      imageUrl: menuForm.imageUrl.trim(),
      prepTimeMins: Number(menuForm.prepTimeMins) || 12,
    };

    try {
      if (editingItem) {
        const updated = await apiFetch<MenuItem>(
          `/api/menu/${editingItem.id}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          session.token
        );
        setMenu((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        showToast(`Updated "${updated.name}" — live on all table QR menus.`);
      } else {
        const created = await apiFetch<MenuItem>(
          '/api/menu',
          { method: 'POST', body: JSON.stringify(payload) },
          session.token
        );
        setMenu((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
        showToast(`Added "${created.name}" — live on all table QR menus.`);
      }
      setShowMenuForm(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save menu item.');
    }
  };

  const handleToggleStock = async (item: MenuItem) => {
    try {
      const updated = await apiFetch<MenuItem>(
        `/api/menu/${item.id}`,
        { method: 'PUT', body: JSON.stringify({ available: !item.available }) },
        session.token
      );
      setMenu((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update stock status.');
    }
  };

  const handleDeleteMenu = async (id: string) => {
    try {
      await apiFetch(`/api/menu/${id}`, { method: 'DELETE' }, session.token);
      setMenu((prev) => prev.filter((m) => m.id !== id));
      showToast('Menu item removed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete menu item.');
    }
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<RestaurantTable>(
        '/api/tables',
        {
          method: 'POST',
          body: JSON.stringify({
            code: newTableCode.trim().toUpperCase(),
            label: newTableLabel.trim(),
            seats: Number(newTableSeats) || 4,
          }),
        },
        session.token
      );
      setTables((prev) => (prev.some((t) => t.id === created.id) ? prev : [...prev, created]));
      setNewTableCode('');
      setNewTableLabel('');
      showToast(`Created permanent QR for ${created.label}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create table QR.');
    }
  };

  const handleDeleteTable = async (id: string) => {
    try {
      await apiFetch(`/api/tables/${id}`, { method: 'DELETE' }, session.token);
      setTables((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete table.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setSavingSettings(true);
    try {
      const updated = await apiFetch<BusinessSettings>(
        '/api/settings',
        { method: 'PUT', body: JSON.stringify(settingsDraft) },
        session.token
      );
      setSettings(updated);
      setSettingsDraft(updated);

      if (newOwnerPin.trim() || newKitchenPin.trim()) {
        await apiFetch(
          '/api/auth/update-pins',
          {
            method: 'POST',
            body: JSON.stringify({
              ...(newOwnerPin.trim() ? { ownerPin: newOwnerPin.trim() } : {}),
              ...(newKitchenPin.trim() ? { kitchenPin: newKitchenPin.trim() } : {}),
            }),
          },
          session.token
        );
        setNewOwnerPin('');
        setNewKitchenPin('');
      }
      showToast('Business settings & payment setup saved!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const pendingApprovalOrders = useMemo(
    () => orders.filter((o) => o.status === 'pending_owner'),
    [orders]
  );

  const activeLiveOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'cancelled' &&
          (o.status !== 'served' || o.paymentStatus === 'unpaid')
      ),
    [orders]
  );

  const filteredHistoryOrders = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (historyPaymentFilter === 'paid' && o.paymentStatus !== 'paid') return false;
      if (historyPaymentFilter === 'unpaid' && o.paymentStatus !== 'unpaid') return false;
      if (
        q &&
        !o.orderNumber.toLowerCase().includes(q) &&
        !o.tableLabel.toLowerCase().includes(q) &&
        !o.customerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, historySearch, historyPaymentFilter]);

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const paidOrders = validOrders.filter((o) => o.paymentStatus === 'paid');
    const totalRevenue = paidOrders.reduce((s, o) => s + o.totalAmount, 0);
    const upiRevenue = paidOrders
      .filter((o) => o.paymentMethod === 'upi')
      .reduce((s, o) => s + o.totalAmount, 0);
    const unpaidAmount = validOrders
      .filter((o) => o.paymentStatus === 'unpaid')
      .reduce((s, o) => s + o.totalAmount, 0);
    return {
      totalOrders: validOrders.length,
      paidCount: paidOrders.length,
      totalRevenue,
      upiRevenue,
      unpaidAmount,
    };
  }, [orders]);

  const handleExportCsv = () => {
    const header = ['OrderNo', 'Table', 'Guest', 'Status', 'PaymentStatus', 'Method', 'Total', 'CreatedAt'];
    const rows = filteredHistoryOrders.map((o) => [
      o.orderNumber,
      o.tableLabel,
      o.customerName.replace(/,/g, ' '),
      o.status,
      o.paymentStatus,
      o.paymentMethod || '',
      o.totalAmount.toFixed(2),
      o.createdAt,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orders-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading || !settings || !settingsDraft) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <p className="text-sm text-stone-600">Loading Owner Counter Console...</p>
      </div>
    );
  }

  const cur = settings.currencySymbol || '₹';

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-stone-200 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-stone-200">
          <div className="font-display font-bold text-base text-stone-900 truncate">
            {settings.restaurantName}
          </div>
          <div className="text-xs text-stone-500 mt-0.5">Owner Counter Desk</div>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {[
            { id: 'orders' as const, label: 'Live Orders', icon: LayoutDashboard, count: pendingApprovalOrders.length },
            { id: 'menu' as const, label: 'Menu Manager', icon: UtensilsCrossed },
            { id: 'tables' as const, label: 'Table QR Codes', icon: QrCode },
            { id: 'history' as const, label: 'Order History', icon: History },
            { id: 'settings' as const, label: 'Business Setup', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  unlockAudio();
                  setActiveTab(item.id);
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.count ? (
                  <span className="font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded bg-orange-600 text-white">
                    {item.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-3 border-t border-stone-200 hidden lg:block space-y-1.5">
          <button
            type="button"
            onClick={onOpenKitchenMode}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-800 flex items-center gap-2 transition-colors"
          >
            <ChefHat className="w-4 h-4 text-orange-600" />
            Open Kitchen Tab View
          </button>
          <button
            type="button"
            onClick={() => onOpenCustomerPreview(tables[0]?.code || 'T1')}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-xs font-semibold text-stone-800 flex items-center gap-2 transition-colors"
          >
            <ExternalLink className="w-4 h-4 text-stone-500" />
            Preview Customer QR Menu
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="bg-white border-b border-stone-200 px-5 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-stone-500 min-w-0">
            <span className="font-medium text-stone-900 truncate">
              {activeTab === 'orders' && 'Counter / Live Orders'}
              {activeTab === 'menu' && 'Counter / Menu Manager'}
              {activeTab === 'tables' && 'Counter / Permanent Table QR Codes'}
              {activeTab === 'history' && 'Counter / Sales & Order History'}
              {activeTab === 'settings' && 'Counter / Business & Payment Setup'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-600' : 'bg-amber-500'}`}
              />
              {wsConnected ? 'Live Sync' : 'Reconnecting'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setSoundEnabled((s) => !s);
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-700 flex items-center gap-1.5 whitespace-nowrap"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-600" /> : <VolumeX className="w-4 h-4 text-stone-400" />}
              Sound {soundEnabled ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={onBackToLauncher}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-700 whitespace-nowrap"
            >
              Roles
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock
            </button>
          </div>
        </header>

        {toastMsg && (
          <div className="bg-emerald-900 text-white px-5 py-2.5 text-xs font-medium flex items-center justify-between">
            <span>{toastMsg}</span>
            <button type="button" onClick={() => setToastMsg('')} className="text-emerald-200 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 p-5 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {/* TAB 1: LIVE ORDERS */}
          {activeTab === 'orders' && (
            <>
              {/* Pending Approval Alert Strip */}
              {pendingApprovalOrders.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-orange-700">
                    <Bell className="w-4 h-4" />
                    Incoming Table Orders Waiting for Kitchen Transfer ({pendingApprovalOrders.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {pendingApprovalOrders.map((order) => (
                      <div
                        key={order.id}
                        className="bg-white border-2 border-orange-500 rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-display font-extrabold text-xl text-stone-900">
                                {order.tableLabel}
                              </div>
                              <div className="text-xs text-stone-500 mt-0.5">
                                <span className="font-mono font-semibold text-stone-800">
                                  {order.orderNumber}
                                </span>{' '}
                                · {order.customerName} ·{' '}
                                <span className="tabular-nums">
                                  {new Date(order.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                            </div>
                            <span className="font-mono font-bold text-lg tabular-nums text-stone-900">
                              {cur}
                              {order.totalAmount}
                            </span>
                          </div>

                          <ul className="mt-3 pt-3 border-t border-stone-100 space-y-1.5 text-sm">
                            {order.items.map((item, i) => (
                              <li key={`${item.menuItemId}-${i}`} className="flex justify-between">
                                <span className="font-medium text-stone-800">
                                  {item.quantity}x {item.name}
                                  {item.note && (
                                    <span className="block text-xs text-orange-700 font-normal">
                                      Note: {item.note}
                                    </span>
                                  )}
                                </span>
                                <span className="font-mono tabular-nums text-stone-600">
                                  {cur}
                                  {item.price * item.quantity}
                                </span>
                              </li>
                            ))}
                          </ul>

                          {order.customerNote && (
                            <p className="mt-2.5 text-xs bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-orange-900">
                              Guest Note: {order.customerNote}
                            </p>
                          )}
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, 'sent_to_kitchen')}
                            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                          >
                            <ChefHat className="w-4 h-4" />
                            Send to Kitchen Tab
                          </button>
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, 'cancelled')}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 hover:bg-red-50 hover:text-red-700 text-xs font-semibold text-stone-600 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Active Orders & Counter Billing */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-lg text-stone-900">
                    Active Tables &amp; Billing ({activeLiveOrders.length})
                  </h2>
                </div>

                {activeLiveOrders.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center">
                    <QrCode className="w-10 h-10 text-stone-400 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-stone-800">
                      No active orders right now
                    </p>
                    <p className="text-xs text-stone-500 mt-1 max-w-md mx-auto">
                      When a customer scans a table QR code and places an order, a live popup will alert you right here.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenCustomerPreview(tables[0]?.code || 'T1')}
                      className="mt-4 min-h-[40px] px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold"
                    >
                      Simulate Customer QR Order
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeLiveOrders
                      .filter((o) => o.status !== 'pending_owner')
                      .map((order) => (
                        <div
                          key={order.id}
                          className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-display font-bold text-lg text-stone-900">
                                  {order.tableLabel}
                                </div>
                                <div className="text-xs text-stone-500 mt-0.5">
                                  <span className="font-mono font-semibold text-stone-800">
                                    {order.orderNumber}
                                  </span>{' '}
                                  · {ORDER_STATUS_TEXT[order.status]} ·{' '}
                                  <span
                                    className={
                                      order.paymentStatus === 'paid'
                                        ? 'text-emerald-700 font-semibold'
                                        : 'text-amber-700 font-semibold'
                                    }
                                  >
                                    {order.paymentStatus === 'paid'
                                      ? `Paid (${(order.paymentMethod || 'cash').toUpperCase()})`
                                      : 'Unpaid'}
                                  </span>
                                </div>
                              </div>
                              <span className="font-mono font-bold text-base tabular-nums text-stone-900">
                                {cur}
                                {order.totalAmount}
                              </span>
                            </div>

                            <div className="mt-3 pt-3 border-t border-stone-100 space-y-1 text-xs text-stone-700">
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
                          </div>

                          <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-100">
                            {order.paymentStatus === 'unpaid' && (
                              <button
                                type="button"
                                onClick={() => setUpiModalOrder(order)}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Collect Payment / UPI QR
                              </button>
                            )}
                            {order.status === 'ready' && (
                              <button
                                type="button"
                                onClick={() => updateOrderStatus(order.id, 'served')}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Mark Served
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setBillModalOrder(order)}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Print Bill
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* TAB 2: MENU MANAGER */}
          {activeTab === 'menu' && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-xl text-stone-900">
                    Restaurant Menu ({menu.length} Dishes)
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Any updates here appear instantly on all customer phones—your printed table QR codes stay valid forever.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAddDishForm}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Add Menu Item
                </button>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                        <th className="py-3 px-4">Dish</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4 text-right">Price</th>
                        <th className="py-3 px-4">Availability</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {menu.map((item) => (
                        <tr key={item.id} className="hover:bg-stone-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-stone-900">{item.name}</div>
                            <div className="text-xs text-stone-500">
                              {item.isVeg ? 'Veg' : 'Non-Veg'} · {item.prepTimeMins} mins
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-stone-600">{item.category}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                            {cur}
                            {item.price}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => handleToggleStock(item)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                item.available
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-stone-100 text-stone-500 border border-stone-200'
                              }`}
                            >
                              {item.available ? 'In Stock' : 'Out of Stock'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditDishForm(item)}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100"
                                aria-label={`Edit ${item.name}`}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMenu(item.id)}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-stone-500 hover:text-red-600 hover:bg-red-50"
                                aria-label={`Delete ${item.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: TABLE QR CODES */}
          {activeTab === 'tables' && (
            <section className="space-y-5">
              <div>
                <h2 className="font-display font-bold text-xl text-stone-900">
                  Permanent Table QR Codes
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Print and place each QR code once on its table. Even if you change menu items, rates, restaurant name, or UPI ID later, the same QR codes continue working automatically.
                </p>
              </div>

              <form
                onSubmit={handleAddTable}
                className="bg-white border border-stone-200 rounded-2xl p-4 flex flex-wrap items-end gap-3"
              >
                <div className="w-28">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Table Code
                  </label>
                  <input
                    type="text"
                    required
                    value={newTableCode}
                    onChange={(e) => setNewTableCode(e.target.value)}
                    placeholder="e.g. T7"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono uppercase"
                  />
                </div>
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Display Label
                  </label>
                  <input
                    type="text"
                    required
                    value={newTableLabel}
                    onChange={(e) => setNewTableLabel(e.target.value)}
                    placeholder="e.g. Table 7 (Garden)"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div className="w-24">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Seats
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={newTableSeats}
                    onChange={(e) => setNewTableSeats(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Generate Table QR
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {tables.map((tbl) => (
                  <TableQrCard
                    key={tbl.id}
                    table={tbl}
                    settings={settings}
                    onOpenMenu={onOpenCustomerPreview}
                    onDelete={handleDeleteTable}
                  />
                ))}
              </div>
            </section>
          )}

          {/* TAB 4: ORDER HISTORY & SALES */}
          {activeTab === 'history' && (
            <section className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-xl text-stone-900">
                    Order History &amp; Daily Ledger
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Every table order and payment settlement is recorded automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
              </div>

              {/* 4-column Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-stone-200 rounded-2xl p-4">
                  <div className="text-xs text-stone-500">Total Orders</div>
                  <div className="font-mono font-bold text-2xl tabular-nums text-stone-900 mt-1">
                    {metrics.totalOrders}
                  </div>
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl p-4">
                  <div className="text-xs text-stone-500">Collected Revenue</div>
                  <div className="font-mono font-bold text-2xl tabular-nums text-emerald-700 mt-1">
                    {cur}
                    {metrics.totalRevenue.toFixed(0)}
                  </div>
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl p-4">
                  <div className="text-xs text-stone-500">UPI Collections</div>
                  <div className="font-mono font-bold text-2xl tabular-nums text-stone-900 mt-1">
                    {cur}
                    {metrics.upiRevenue.toFixed(0)}
                  </div>
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl p-4">
                  <div className="text-xs text-stone-500">Pending Bills</div>
                  <div className="font-mono font-bold text-2xl tabular-nums text-amber-700 mt-1">
                    {cur}
                    {metrics.unpaidAmount.toFixed(0)}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search by Order #, Table, or Guest name..."
                    className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl border border-stone-200 bg-white text-sm"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-xl shrink-0">
                  {(['all', 'paid', 'unpaid'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setHistoryPaymentFilter(f)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                        historyPaymentFilter === f
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                        <th className="py-3 px-4">Order #</th>
                        <th className="py-3 px-4">Table &amp; Guest</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Payment</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {filteredHistoryOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-stone-500">
                            No matching orders found.
                          </td>
                        </tr>
                      ) : (
                        filteredHistoryOrders.map((order) => (
                          <tr key={order.id} className="hover:bg-stone-50/70">
                            <td className="py-3 px-4 font-mono text-xs font-semibold">
                              <div>{order.orderNumber}</div>
                              <div className="text-[11px] text-stone-400 tabular-nums font-normal">
                                {new Date(order.createdAt).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs">
                              <div className="font-semibold text-stone-900">{order.tableLabel}</div>
                              <div className="text-stone-500">{order.customerName}</div>
                            </td>
                            <td className="py-3 px-4 text-xs text-stone-700">
                              {ORDER_STATUS_TEXT[order.status]}
                            </td>
                            <td className="py-3 px-4 text-xs">
                              {order.paymentStatus === 'paid' ? (
                                <span className="font-semibold text-emerald-700">
                                  Paid ({(order.paymentMethod || 'cash').toUpperCase()})
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setUpiModalOrder(order)}
                                  className="text-orange-600 hover:underline font-semibold"
                                >
                                  Collect Payment
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                              {cur}
                              {order.totalAmount.toFixed(2)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setBillModalOrder(order)}
                                className="min-h-[34px] px-3 py-1 rounded-lg border border-stone-200 hover:bg-stone-100 text-xs font-medium text-stone-700"
                              >
                                Bill
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* TAB 5: BUSINESS & PAYMENT SETTINGS */}
          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-6 max-w-3xl">
              <div>
                <h2 className="font-display font-bold text-xl text-stone-900">
                  Business &amp; Payment Customization
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Customize your company name, GST/tax rate, UPI QR payment details, accepted payment methods, and staff PINs.
                </p>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <h3 className="font-display font-semibold text-sm text-stone-900 border-b border-stone-100 pb-2">
                  Restaurant Identity &amp; Tax
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Company / Restaurant Name
                    </label>
                    <input
                      type="text"
                      required
                      value={settingsDraft.restaurantName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, restaurantName: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.phone}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, phone: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Tagline (shown on Customer Menu)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.tagline}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, tagline: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Address (printed on Bills)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.address}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, address: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      GSTIN / Tax ID (optional)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.gstNumber}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, gstNumber: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">
                        Tax Rate (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        step={0.5}
                        value={settingsDraft.taxRatePercent}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            taxRatePercent: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">
                        Currency Symbol
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        value={settingsDraft.currencySymbol}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            currencySymbol: e.target.value,
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <h3 className="font-display font-semibold text-sm text-stone-900 border-b border-stone-100 pb-2">
                  Payment Methods &amp; Dynamic UPI QR
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Merchant UPI ID (VPA)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.upiId}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, upiId: e.target.value })
                      }
                      placeholder="yourcafe@okicici"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      UPI Payee Name
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.upiPayeeName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, upiPayeeName: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-1">
                  {(
                    [
                      { key: 'upi', label: 'Accept Dynamic UPI QR' },
                      { key: 'cash', label: 'Accept Cash at Counter' },
                      { key: 'card', label: 'Accept Card / POS' },
                    ] as const
                  ).map((pm) => (
                    <label key={pm.key} className="inline-flex items-center gap-2 text-sm text-stone-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsDraft.paymentMethods[pm.key]}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            paymentMethods: {
                              ...settingsDraft.paymentMethods,
                              [pm.key]: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 rounded accent-orange-600"
                      />
                      {pm.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
                <h3 className="font-display font-semibold text-sm text-stone-900 border-b border-stone-100 pb-2">
                  Kitchen Thermal Printer &amp; Staff PINs
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Thermal Roll Width
                    </label>
                    <select
                      value={settingsDraft.printerPaperWidth}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          printerPaperWidth: e.target.value === '80mm' ? '80mm' : '58mm',
                        })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                    >
                      <option value="58mm">58mm (2-inch Mobile Printer)</option>
                      <option value="80mm">80mm (3-inch Kitchen Printer)</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-sm text-stone-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settingsDraft.autoPrintOnKitchenReceive}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            autoPrintOnKitchenReceive: e.target.checked,
                          })
                        }
                        className="w-4 h-4 rounded accent-orange-600"
                      />
                      Auto-print KOT when Kitchen receives order
                    </label>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Receipt Footer Message
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.receiptFooter}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, receiptFooter: e.target.value })
                      }
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      New Owner PIN (leave blank to keep current)
                    </label>
                    <input
                      type="password"
                      value={newOwnerPin}
                      onChange={(e) => setNewOwnerPin(e.target.value)}
                      placeholder="Min 4 chars"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      New Kitchen PIN (leave blank to keep current)
                    </label>
                    <input
                      type="password"
                      value={newKitchenPin}
                      onChange={(e) => setNewKitchenPin(e.target.value)}
                      placeholder="Min 4 chars"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
              >
                {savingSettings ? 'Saving...' : 'Save Business Customization'}
              </button>
            </form>
          )}
        </main>
      </div>

      {/* INCOMING CUSTOMER ORDER POPUP MODAL */}
      {incomingPopupOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border-2 border-orange-600 w-full max-w-md overflow-hidden shadow-2xl">
            <div className="bg-orange-600 text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Bell className="w-5 h-5" />
                <div>
                  <div className="font-display font-bold text-base">New Table Order Received</div>
                  <div className="text-xs text-orange-100">
                    {incomingPopupOrder.tableLabel} · {incomingPopupOrder.orderNumber}
                  </div>
                </div>
              </div>
              <span className="font-mono font-bold text-lg tabular-nums">
                {cur}
                {incomingPopupOrder.totalAmount}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-xs text-stone-500">
                Customer: <span className="font-semibold text-stone-900">{incomingPopupOrder.customerName}</span>
              </div>

              <ul className="divide-y divide-stone-100 text-sm max-h-56 overflow-y-auto">
                {incomingPopupOrder.items.map((item, idx) => (
                  <li key={`${item.menuItemId}-${idx}`} className="py-2 flex justify-between gap-2">
                    <span className="font-medium text-stone-900">
                      {item.quantity}x {item.name}
                      {item.note && (
                        <span className="block text-xs text-orange-700 font-normal">
                          Note: {item.note}
                        </span>
                      )}
                    </span>
                    <span className="font-mono tabular-nums text-stone-700">
                      {cur}
                      {item.price * item.quantity}
                    </span>
                  </li>
                ))}
              </ul>

              {incomingPopupOrder.customerNote && (
                <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-900">
                  Special Note: {incomingPopupOrder.customerNote}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => updateOrderStatus(incomingPopupOrder.id, 'sent_to_kitchen')}
                  className="col-span-2 min-h-[48px] px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <ChefHat className="w-4 h-4" />
                  Accept &amp; Send to Kitchen Tab
                </button>
                <button
                  type="button"
                  onClick={() => setIncomingPopupOrder(null)}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Review Later
                </button>
                <button
                  type="button"
                  onClick={() => updateOrderStatus(incomingPopupOrder.id, 'cancelled')}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Reject Order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MENU MODAL */}
      {showMenuForm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-stone-200 w-full max-w-lg overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <h3 className="font-display font-bold text-base text-stone-900">
                {editingItem ? 'Edit Menu Dish' : 'Add New Menu Dish'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMenuForm(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMenu} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Dish Name
                  </label>
                  <input
                    type="text"
                    required
                    value={menuForm.name}
                    onChange={(e) => setMenuForm({ ...menuForm, name: e.target.value })}
                    placeholder="e.g. Masala Dosa"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    required
                    value={menuForm.category}
                    onChange={(e) => setMenuForm({ ...menuForm, category: e.target.value })}
                    placeholder="Starters / Main Course / Beverages"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Price ({cur})
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={menuForm.price}
                    onChange={(e) => setMenuForm({ ...menuForm, price: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Prep Time (mins)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={menuForm.prepTimeMins}
                    onChange={(e) => setMenuForm({ ...menuForm, prepTimeMins: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Dish Photo Preset
                  </label>
                  <select
                    value={menuForm.imageUrl}
                    onChange={(e) => setMenuForm({ ...menuForm, imageUrl: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    {PRESET_PHOTOS.map((p) => (
                      <option key={p.label} value={p.url}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={menuForm.description}
                    onChange={(e) => setMenuForm({ ...menuForm, description: e.target.value })}
                    placeholder="Short appetizing description..."
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center gap-6">
                <label className="inline-flex items-center gap-2 text-sm text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuForm.isVeg}
                    onChange={(e) => setMenuForm({ ...menuForm, isVeg: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Vegetarian Dish
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuForm.available}
                    onChange={(e) => setMenuForm({ ...menuForm, available: e.target.checked })}
                    className="w-4 h-4 accent-orange-600"
                  />
                  Currently In Stock
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMenuForm(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
                >
                  {editingItem ? 'Save Changes' : 'Add to Live Menu'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {upiModalOrder && (
        <UpiCounterModal
          order={upiModalOrder}
          settings={settings}
          onMarkPaid={markOrderPaid}
          onClose={() => setUpiModalOrder(null)}
        />
      )}

      {billModalOrder && (
        <ThermalReceiptView
          order={billModalOrder}
          settings={settings}
          mode="bill"
          onClose={() => setBillModalOrder(null)}
        />
      )}
    </div>
  );
}
