import React, { useEffect, useState } from 'react';
import { Delete, Loader2, Lock } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import type { ProfileSummary, User } from '../types';
import { btn, input } from '../components/ui';

export default function Login() {
  const { setUser, refreshLibraries } = useAuth();
  const [profiles, setProfiles] = useState<ProfileSummary[] | null>(null);
  const [selected, setSelected] = useState<ProfileSummary | null>(null);
  const [pin, setPin] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ profiles: ProfileSummary[] }>('/api/auth/profiles')
      .then((d) => setProfiles(d.profiles))
      .catch(() => setProfiles([]));
  }, []);

  const signIn = async (profile: ProfileSummary, creds: { pin?: string; password?: string } = {}) => {
    setBusy(true);
    setError('');
    try {
      const r = await apiFetch<{ user: User }>('/api/auth/profile-login', {
        method: 'POST',
        json: { userId: profile.id, ...creds },
      });
      setUser(r.user);
      refreshLibraries();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  // Members without a PIN sign in with one tap. Admins always need a PIN or their password.
  const needsPasswordOnly = (p: ProfileSummary) => !p.hasPin && p.role === 'admin';

  const choose = (p: ProfileSummary) => {
    if (!p.hasPin && !needsPasswordOnly(p)) {
      signIn(p);
      return;
    }
    setSelected(p);
    setPin('');
    setPassword('');
    setUsePassword(needsPasswordOnly(p));
    setError('');
  };

  const pressDigit = (d: string) => {
    if (!selected || busy) return;
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) signIn(selected, { pin: next });
  };

  if (!profiles) {
    return <div className="min-h-screen" />;
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-12 safe-top">
      {!selected ? (
        <>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Who's watching?</h1>
          <div className="mt-10 flex flex-wrap justify-center gap-6 sm:gap-10">
            {profiles.map((p) => (
              <button key={p.id} onClick={() => choose(p)} disabled={busy} className="group flex flex-col items-center gap-3 w-28">
                <div
                  className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl flex items-center justify-center text-5xl shadow-xl transition group-hover:scale-105 group-hover:ring-4 group-hover:ring-white/70 group-active:scale-95"
                  style={{ backgroundColor: p.avatarColor }}
                >
                  {p.avatarEmoji}
                  {(p.hasPin || needsPasswordOnly(p)) && (
                    <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[#0b0d12] flex items-center justify-center">
                      <Lock className="w-3.5 h-3.5 text-zinc-300" />
                    </span>
                  )}
                </div>
                <span className="text-sm font-medium text-zinc-300 group-hover:text-white truncate max-w-full">
                  {p.displayName}
                </span>
              </button>
            ))}
          </div>
          {busy && <Loader2 className="mt-8 w-6 h-6 animate-spin text-amber-400" />}
          {error && <div className="mt-6 text-sm text-red-300">{error}</div>}
        </>
      ) : (
        <div className="w-full max-w-xs flex flex-col items-center">
          <div className="w-20 h-20 rounded-3xl flex items-center justify-center text-4xl" style={{ backgroundColor: selected.avatarColor }}>
            {selected.avatarEmoji}
          </div>
          <div className="mt-3 text-lg font-semibold text-white">{selected.displayName}</div>

          {!usePassword ? (
            <>
              <div className="mt-6 text-sm text-zinc-400">Enter your PIN</div>
              <div className="mt-4 flex gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className={`w-3.5 h-3.5 rounded-full ${i < pin.length ? 'bg-amber-400' : 'bg-white/15'}`} />
                ))}
              </div>
              <div className="mt-8 grid grid-cols-3 gap-4">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
                  k === '' ? (
                    <div key="blank" />
                  ) : (
                    <button
                      key={k}
                      onClick={() => (k === 'del' ? setPin((p) => p.slice(0, -1)) : pressDigit(k))}
                      className="w-16 h-16 rounded-full bg-white/[0.07] hover:bg-white/[0.12] active:bg-white/20 text-2xl font-medium text-white flex items-center justify-center"
                      aria-label={k === 'del' ? 'Delete' : k}
                    >
                      {k === 'del' ? <Delete className="w-6 h-6" /> : k}
                    </button>
                  )
                )}
              </div>
              <button onClick={() => setUsePassword(true)} className="mt-6 text-xs text-zinc-400 underline">
                Use password instead
              </button>
            </>
          ) : (
            <form
              className="mt-6 w-full space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                signIn(selected, { password });
              }}
            >
              {needsPasswordOnly(selected) && (
                <div className="text-center text-sm text-zinc-400">Admin profiles sign in with a password.</div>
              )}
              <input className={input} type="password" placeholder="Password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="submit" className={`${btn.primary} w-full`} disabled={busy || !password}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Sign in
              </button>
            </form>
          )}

          {error && <div className="mt-5 text-sm text-red-300">{error}</div>}
          <button onClick={() => setSelected(null)} className="mt-8 text-sm text-zinc-400 hover:text-white">
            Back to profiles
          </button>
        </div>
      )}
    </div>
  );
}
