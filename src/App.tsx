import { useEffect, useState } from 'react';
import { ArrowRight, ChefHat, Laptop, QrCode, Smartphone } from 'lucide-react';
import type { AppRole, AuthSession, AuthStatus, BusinessSettings, RestaurantTable } from './types';
import { apiFetch } from './utils/api';
import { unlockAudio } from './utils/sound';
import { CustomerMenuView } from './components/CustomerMenuView';
import { KitchenTabletView } from './components/KitchenTabletView';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { StaffAuthGate } from './components/StaffAuthGate';

function parseUrlState(): { role: AppRole; tableCode: string } {
  const params = new URLSearchParams(window.location.search);
  const table = params.get('table');
  if (table && table.trim()) {
    return { role: 'customer', tableCode: table.trim().toUpperCase() };
  }
  const mode = params.get('mode');
  if (mode === 'owner') return { role: 'owner', tableCode: 'T1' };
  if (mode === 'kitchen') return { role: 'kitchen', tableCode: 'T1' };
  return { role: 'landing', tableCode: 'T1' };
}

export default function App() {
  const initial = parseUrlState();
  const [role, setRole] = useState<AppRole>(initial.role);
  const [tableCode, setTableCode] = useState<string>(initial.tableCode);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    claimed: false,
    envOwnerConfigured: false,
    envKitchenConfigured: false,
    hasKitchenPin: false,
  });
  const [publicSettings, setPublicSettings] = useState<BusinessSettings | null>(null);
  const [publicTables, setPublicTables] = useState<RestaurantTable[]>([]);

  const loadBootstrapInfo = () => {
    apiFetch<AuthStatus>('/api/auth/status')
      .then(setAuthStatus)
      .catch(() => {});

    apiFetch<{ settings: BusinessSettings; tables: RestaurantTable[] }>(
      '/api/public/bootstrap?table=T1'
    )
      .then((data) => {
        setPublicSettings(data.settings);
        setPublicTables(data.tables);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadBootstrapInfo();
    const onPopState = () => {
      const next = parseUrlState();
      setRole(next.role);
      setTableCode(next.tableCode);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (nextRole: AppRole, nextTable = tableCode) => {
    unlockAudio();
    const url = new URL(window.location.href);
    url.searchParams.delete('table');
    url.searchParams.delete('mode');

    if (nextRole === 'customer') {
      url.searchParams.set('table', nextTable);
    } else if (nextRole === 'owner' || nextRole === 'kitchen') {
      url.searchParams.set('mode', nextRole);
    }

    window.history.pushState({}, '', url.toString());
    setRole(nextRole);
    setTableCode(nextTable);
  };

  if (role === 'customer') {
    return (
      <CustomerMenuView
        tableCode={tableCode}
        onSwitchTable={(code) => navigateTo('customer', code)}
        onBackToLauncher={() => navigateTo('landing')}
      />
    );
  }

  if (role === 'owner') {
    if (!session || session.role !== 'owner') {
      return (
        <StaffAuthGate
          targetRole="owner"
          authStatus={authStatus}
          onSuccess={(newSession, updatedSettings) => {
            setSession(newSession);
            if (updatedSettings) setPublicSettings(updatedSettings);
            loadBootstrapInfo();
          }}
          onBack={() => navigateTo('landing')}
        />
      );
    }
    return (
      <OwnerDashboardView
        session={session}
        onLogout={() => {
          setSession(null);
          navigateTo('landing');
        }}
        onOpenCustomerPreview={(code) => navigateTo('customer', code)}
        onOpenKitchenMode={() => navigateTo('kitchen')}
        onBackToLauncher={() => navigateTo('landing')}
      />
    );
  }

  if (role === 'kitchen') {
    if (!session) {
      return (
        <StaffAuthGate
          targetRole="kitchen"
          authStatus={authStatus}
          onSuccess={(newSession, updatedSettings) => {
            setSession(newSession);
            if (updatedSettings) setPublicSettings(updatedSettings);
            loadBootstrapInfo();
          }}
          onBack={() => navigateTo('landing')}
        />
      );
    }
    return (
      <KitchenTabletView
        session={session}
        onLogout={() => {
          setSession(null);
          navigateTo('landing');
        }}
        onBackToLauncher={() => navigateTo('landing')}
      />
    );
  }

  // Landing Role Launcher
  const brandName = publicSettings?.restaurantName || 'DineFlow POS';
  const defaultTable = publicTables[0]?.code || 'T1';

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="bg-white border-b border-stone-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <span className="font-display font-bold text-lg text-stone-900 whitespace-nowrap shrink-0">
            {brandName}
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              onClick={() => navigateTo('owner')}
              className="hover:text-stone-900 transition-colors whitespace-nowrap shrink-0"
            >
              Owner Desk
            </button>
            <button
              type="button"
              onClick={() => navigateTo('kitchen')}
              className="hover:text-stone-900 transition-colors whitespace-nowrap shrink-0"
            >
              Kitchen Tablet
            </button>
            <button
              type="button"
              onClick={() => navigateTo('customer', defaultTable)}
              className="hover:text-stone-900 transition-colors whitespace-nowrap shrink-0"
            >
              Customer QR Menu
            </button>
          </nav>

          <button
            type="button"
            onClick={() => navigateTo('owner')}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            Launch Owner Desk
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 sm:py-14 space-y-10">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold text-orange-700">
            2–3 Staff Restaurant Operations · Real-Time Table-to-Kitchen Sync
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl text-stone-900 tracking-tight [text-wrap:balance]">
            Scan, order, alert counter, and auto-print in the kitchen.
          </h1>
          <p className="text-base text-stone-600 leading-relaxed">
            Built for compact teams. Print permanent table QR codes once, update your menu and prices anytime from your laptop, accept orders with instant popups, auto-print 58mm/80mm KOT tickets on your kitchen Android tablet, and collect dynamic UPI payments.
          </p>
        </div>

        {/* 3 Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => navigateTo('owner')}
            className="text-left bg-white border border-stone-200 hover:border-orange-500 rounded-2xl p-6 flex flex-col justify-between gap-6 transition-colors group"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-stone-900 text-white flex items-center justify-center mb-4">
                <Laptop className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-stone-900">
                Owner Laptop Desk
              </h2>
              <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
                Receive instant order popups with sound, transfer orders to kitchen, update live menu, print permanent table QRs, collect UPI/Cash, and customize business settings.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-600 group-hover:translate-x-0.5 transition-transform">
              Open Owner Desk
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('kitchen')}
            className="text-left bg-slate-900 border border-slate-800 hover:border-orange-500 rounded-2xl p-6 flex flex-col justify-between gap-6 text-white transition-colors group"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-orange-600 text-white flex items-center justify-center mb-4">
                <ChefHat className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-white">
                Kitchen Android Tablet
              </h2>
              <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
                High-contrast ticket display with 58mm/80mm Bluetooth Thermal Printer pairing, automatic KOT printing on order arrival, and RawBT support.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-400 group-hover:translate-x-0.5 transition-transform">
              Open Kitchen Tab
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>

          <div className="bg-white border border-stone-200 rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div>
              <div className="w-11 h-11 rounded-xl bg-orange-50 border border-orange-200 text-orange-700 flex items-center justify-center mb-4">
                <Smartphone className="w-5 h-5" />
              </div>
              <h2 className="font-display font-bold text-lg text-stone-900">
                Customer Table QR Menu
              </h2>
              <p className="text-sm text-stone-600 mt-1.5 leading-relaxed">
                What guests see when they scan a table QR. Browse live menu &amp; rates, place orders with notes, track kitchen progress, and pay via Dynamic UPI QR.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Choose table to preview"
                value={tableCode}
                onChange={(e) => setTableCode(e.target.value)}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold bg-white"
              >
                {(publicTables.length > 0
                  ? publicTables
                  : [{ id: '1', code: 'T1', label: 'Table 1', seats: 4, active: true }]
                ).map((t) => (
                  <option key={t.id} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => navigateTo('customer', tableCode)}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
                Open Table Menu
              </button>
            </div>
          </div>
        </div>

        {/* 4-Step Mechanism Summary */}
        <section className="border-t border-stone-200 pt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              step: '01',
              title: 'Permanent Table QRs',
              desc: 'Generate table QR codes once. Menu and price edits never break printed table stickers.',
            },
            {
              step: '02',
              title: 'Instant Counter Popup',
              desc: 'Customer orders trigger an immediate sound + popup on the Owner laptop with table number.',
            },
            {
              step: '03',
              title: 'Kitchen Auto-Print',
              desc: 'One click forwards to the Kitchen Android tablet and auto-prints 58mm/80mm Bluetooth KOTs.',
            },
            {
              step: '04',
              title: 'Dynamic UPI & Ledger',
              desc: 'Exact-amount UPI QR on customer & counter screens, plus CSV-ready order history.',
            },
          ].map((item) => (
            <div key={item.step} className="space-y-1.5">
              <div className="font-mono text-xs font-bold text-orange-600">{item.step}</div>
              <h3 className="font-display font-semibold text-sm text-stone-900">{item.title}</h3>
              <p className="text-xs text-stone-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
