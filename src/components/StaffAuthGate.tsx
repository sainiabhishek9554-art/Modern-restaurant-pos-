import { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { AuthSession, AuthStatus, BusinessSettings } from '../types';
import { apiFetch } from '../utils/api';
import { unlockAudio } from '../utils/sound';

interface StaffAuthGateProps {
  targetRole: 'owner' | 'kitchen';
  authStatus: AuthStatus;
  onSuccess: (session: AuthSession, updatedSettings?: BusinessSettings) => void;
  onBack: () => void;
}

export function StaffAuthGate({
  targetRole,
  authStatus,
  onSuccess,
  onBack,
}: StaffAuthGateProps) {
  const isFirstRunSetup = !authStatus.claimed && !authStatus.envOwnerConfigured;

  const [restaurantName, setRestaurantName] = useState('Spice & Ember Kitchen');
  const [upiId, setUpiId] = useState('spiceember@okaxis');
  const [ownerPin, setOwnerPin] = useState('');
  const [kitchenPin, setKitchenPin] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setError('');
    if (ownerPin.trim().length < 4) {
      setError('Owner PIN must be at least 4 digits/characters.');
      return;
    }
    if (kitchenPin.trim() && kitchenPin.trim().length < 4) {
      setError('Kitchen PIN must be at least 4 digits/characters (or leave blank to use Owner PIN).');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        role: 'owner';
        settings: BusinessSettings;
      }>('/api/auth/claim', {
        method: 'POST',
        body: JSON.stringify({
          restaurantName: restaurantName.trim(),
          upiId: upiId.trim(),
          ownerPin: ownerPin.trim(),
          kitchenPin: kitchenPin.trim(),
        }),
      });
      onSuccess({ token: res.token, role: res.role }, res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete setup.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setError('');
    if (!loginPin.trim()) {
      setError('Enter your staff PIN.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; role: 'owner' | 'kitchen' }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            role: targetRole,
            pin: loginPin.trim(),
          }),
        }
      );
      onSuccess({ token: res.token, role: res.role });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect PIN.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Role Switcher
        </button>

        {isFirstRunSetup ? (
          <form onSubmit={handleClaim} className="space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display font-bold text-xl text-stone-900">
                  First-Time Restaurant Setup
                </h1>
                <p className="text-xs text-stone-500">
                  Set your business details and Owner PIN to protect counter &amp; kitchen controls.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Restaurant / Business Name
              </label>
              <input
                type="text"
                required
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                placeholder="e.g. Royal Spice Cafe"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Business UPI ID (for Dynamic Payment QR)
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. yourname@okicici"
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Owner PIN (min 4 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={ownerPin}
                  onChange={(e) => setOwnerPin(e.target.value)}
                  placeholder="e.g. 1234"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Kitchen PIN (optional)
                </label>
                <input
                  type="password"
                  value={kitchenPin}
                  onChange={(e) => setKitchenPin(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-medium text-sm transition-colors"
            >
              {loading ? 'Setting Up...' : 'Save & Launch Workspace'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-stone-900 text-white flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display font-bold text-xl text-stone-900">
                  {targetRole === 'owner' ? 'Owner Counter Sign In' : 'Kitchen Tablet Sign In'}
                </h1>
                <p className="text-xs text-stone-500">
                  {targetRole === 'owner'
                    ? 'Enter your Owner PIN to manage orders, menu, QRs, and payments.'
                    : 'Enter your Kitchen PIN (or Owner PIN) to open live KOT tickets.'}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Staff PIN
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  autoFocus
                  value={loginPin}
                  onChange={(e) => setLoginPin(e.target.value)}
                  placeholder="Enter PIN"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 text-base font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white font-medium text-sm transition-colors"
            >
              {loading ? 'Verifying...' : `Unlock ${targetRole === 'owner' ? 'Owner Desk' : 'Kitchen Tab'}`}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
