import React, { useState } from 'react';
import { Lock, ShieldCheck, KeyRound } from 'lucide-react';
import { api } from '../services/api';

interface AuthScreenProps {
  onSuccess: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'pin' | 'password'>('pin');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('livecctvsystem@gmail.com');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.login({ pin });
      onSuccess();
    } catch (err) {
      setError((err as Error).message || 'Invalid PIN');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.login({ email, password });
      onSuccess();
    } catch (err) {
      setError((err as Error).message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickUnlock = async () => {
    setError('');
    setLoading(true);
    try {
      await api.login({ quickDemo: true });
      onSuccess();
    } catch (err) {
      setError((err as Error).message || 'Unable to connect');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col justify-between bg-slate-50 px-5 py-8 safe-top safe-bottom">
      <div className="mx-auto w-full max-w-sm pt-6">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-600 text-white shadow-sm">
            <ShieldCheck className="h-9 w-9" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Live Security System</h1>
          <p className="mt-1 text-sm text-slate-500">Mobile Invoice & Billing Manager</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('pin');
                setError('');
              }}
              className={`min-h-[42px] rounded-lg text-sm font-medium transition ${
                mode === 'pin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Quick PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('password');
                setError('');
              }}
              className={`min-h-[42px] rounded-lg text-sm font-medium transition ${
                mode === 'password' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Email & Password
            </button>
          </div>

          {error && (
            <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {mode === 'pin' ? (
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Enter 4-Digit Business PIN
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute top-3.5 left-3.5 h-5 w-5 text-slate-400" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Default PIN: 1234"
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pr-4 pl-11 text-base tracking-widest text-slate-900 focus:border-sky-600 focus:outline-none"
                    required
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Default family PIN is <span className="font-semibold text-slate-700">1234</span>. You can change it in Business Settings.
                </p>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
              >
                {loading ? 'Unlocking...' : 'Unlock Billing App'}
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
                <input
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-sky-600 focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="h-12 w-full rounded-xl border border-slate-300 px-3.5 text-base text-slate-900 focus:border-sky-600 focus:outline-none"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-sky-600 font-semibold text-white active:bg-sky-700 disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          <div className="mt-4 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={handleQuickUnlock}
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 text-sm font-semibold text-sky-700 active:bg-sky-100"
            >
              <Lock className="h-4 w-4" />
              One-Tap Continue as Mitesh
            </button>
          </div>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        Sakriba Estate, Phase-4, Vatva, Ahmedabad
      </p>
    </div>
  );
};
