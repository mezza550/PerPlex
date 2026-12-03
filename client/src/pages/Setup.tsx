import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Plus, Server, Trash2, UserPlus } from 'lucide-react';
import { ApiError, apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import type { User } from '../types';
import { AVATAR_COLORS, AVATAR_EMOJIS } from '../utils/format';
import { Logo } from '../components/Logo';
import { btn, input } from '../components/ui';

interface Detected {
  found: boolean;
  plexUrl?: string;
  serverName?: string;
  libraries?: { key: string; title: string; type: string }[];
  error?: string;
}

interface ProfileDraft {
  displayName: string;
  username: string;
  password: string;
  pin: string;
  avatarColor: string;
  avatarEmoji: string;
}

const blankProfile = (i: number): ProfileDraft => ({
  displayName: '',
  username: '',
  password: '',
  pin: '',
  avatarColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
  avatarEmoji: AVATAR_EMOJIS[i % AVATAR_EMOJIS.length],
});

export default function Setup() {
  const { setUser, setSetupComplete, refreshLibraries } = useAuth();
  const [detected, setDetected] = useState<Detected | null>(null);
  const [manual, setManual] = useState(false);
  const [plexUrl, setPlexUrl] = useState('http://127.0.0.1:32400');
  const [plexToken, setPlexToken] = useState('');
  const [testResult, setTestResult] = useState<Detected | null>(null);
  const [testing, setTesting] = useState(false);
  const [profiles, setProfiles] = useState<ProfileDraft[]>([blankProfile(0), blankProfile(1)]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<Detected>('/api/setup/detect')
      .then((d) => {
        setDetected(d);
        if (!d.found) setManual(true);
      })
      .catch((e) => {
        setDetected({ found: false });
        setManual(true);
        // Setup only runs on the PerPlex computer; show the server's explanation if that's why.
        if (e instanceof ApiError && e.status === 403) setError(e.message);
      });
  }, []);

  const plexReady = manual ? Boolean(testResult?.found) : Boolean(detected?.found);

  const testManual = async () => {
    setTesting(true);
    setError('');
    try {
      const r = await apiFetch<{ serverName: string; libraries: Detected['libraries'] }>('/api/setup/test-plex', {
        method: 'POST',
        json: { plexUrl, plexToken },
      });
      setTestResult({ found: true, serverName: r.serverName, libraries: r.libraries });
    } catch (e) {
      setTestResult(null);
      setError(e instanceof Error ? e.message : 'Could not reach Plex.');
    } finally {
      setTesting(false);
    }
  };

  const updateProfile = (i: number, patch: Partial<ProfileDraft>) =>
    setProfiles((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const filled = profiles.filter((p) => p.username.trim());
    if (filled.length === 0) return setError('Create at least one profile.');
    for (const p of filled) {
      if (p.password.length < 4) return setError(`Password for ${p.username} needs at least 4 characters.`);
      if (p.pin && !/^\d{4}$/.test(p.pin)) return setError(`PIN for ${p.username} must be 4 digits.`);
    }
    const [admin, ...rest] = filled.map((p) => ({ ...p, displayName: p.displayName.trim() || p.username.trim() }));
    setSaving(true);
    try {
      const r = await apiFetch<{ user: User }>('/api/setup/complete', {
        method: 'POST',
        json: manual
          ? { plexUrl, plexToken, adminUser: admin, extraUsers: rest }
          : { plexUrl: detected?.plexUrl, useDetectedToken: true, adminUser: admin, extraUsers: rest },
      });
      setSetupComplete(true);
      setUser(r.user);
      refreshLibraries();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Setup failed.');
    } finally {
      setSaving(false);
    }
  };

  const info = manual ? testResult : detected;

  return (
    <div className="min-h-screen px-4 py-10 safe-top">
      <form onSubmit={submit} className="max-w-xl mx-auto space-y-6">
        <div className="text-center">
          <Logo className="w-16 h-16 mx-auto block" />
          <h1 className="mt-4 text-2xl font-bold text-white">Set up PerPlex</h1>
          <p className="mt-1 text-sm text-zinc-400">Connect to Plex, then create a profile for each person.</p>
        </div>

        <section className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-5">
          <div className="flex items-center gap-2 text-white font-semibold">
            <Server className="w-4 h-4 text-amber-400" /> Plex server
          </div>

          {!detected && (
            <div className="mt-4 flex items-center gap-2 text-sm text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" /> Looking for Plex on this PC…
            </div>
          )}

          {detected && !manual && detected.found && (
            <div className="mt-4 text-sm">
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="w-4 h-4" /> Found <strong>{detected.serverName}</strong> on this PC
              </div>
              <button type="button" onClick={() => setManual(true)} className="mt-2 text-xs text-zinc-400 underline">
                Use a different server or token
              </button>
            </div>
          )}

          {manual && (
            <div className="mt-4 space-y-3">
              {detected && !detected.found && (
                <p className="text-xs text-zinc-400">
                  Couldn't read a Plex token on this PC automatically. Enter the server address and token.
                </p>
              )}
              <input className={input} value={plexUrl} onChange={(e) => setPlexUrl(e.target.value)} placeholder="http://127.0.0.1:32400" />
              <input
                className={input}
                value={plexToken}
                onChange={(e) => setPlexToken(e.target.value)}
                placeholder="X-Plex-Token"
                type="password"
                autoComplete="off"
              />
              <div className="flex items-center gap-3">
                <button type="button" className={btn.secondary} onClick={testManual} disabled={testing || !plexToken}>
                  {testing && <Loader2 className="w-4 h-4 animate-spin" />} Test connection
                </button>
                {detected?.found && (
                  <button type="button" className="text-xs text-zinc-400 underline" onClick={() => setManual(false)}>
                    Use detected server
                  </button>
                )}
              </div>
              {testResult?.found && (
                <div className="flex items-center gap-2 text-sm text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" /> Connected to {testResult.serverName}
                </div>
              )}
            </div>
          )}

          {info?.found && info.libraries && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {info.libraries.map((l) => (
                <span key={l.key} className="px-2 py-0.5 rounded-full bg-white/[0.06] text-xs text-zinc-300">
                  {l.title}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-5 space-y-5">
          <div className="flex items-center gap-2 text-white font-semibold">
            <UserPlus className="w-4 h-4 text-amber-400" /> Profiles
          </div>
          <p className="text-xs text-zinc-400 -mt-3">
            The first profile is the admin and can manage the Plex connection and other profiles. It always signs in with its PIN or password. For other profiles a PIN is optional;
            profiles without one open with a tap.
          </p>
          {profiles.map((p, i) => (
            <div key={i} className="rounded-xl bg-black/20 border border-white/[0.06] p-4 space-y-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center text-xl shrink-0"
                  style={{ backgroundColor: p.avatarColor }}
                >
                  {p.avatarEmoji}
                </div>
                <div className="flex-1 text-sm font-semibold text-white">
                  {i === 0 ? 'Admin profile' : `Profile ${i + 1}`}
                </div>
                {i > 0 && (
                  <button
                    type="button"
                    onClick={() => setProfiles((prev) => prev.filter((_, idx) => idx !== i))}
                    className="p-2 text-zinc-500 hover:text-red-300"
                    aria-label="Remove profile"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input className={input} placeholder="Name (e.g. Alex)" value={p.displayName} onChange={(e) => updateProfile(i, { displayName: e.target.value })} />
                <input
                  className={input}
                  placeholder="Username"
                  autoCapitalize="none"
                  value={p.username}
                  onChange={(e) => updateProfile(i, { username: e.target.value.replace(/\s/g, '') })}
                />
                <input className={input} placeholder="Password" type="password" value={p.password} onChange={(e) => updateProfile(i, { password: e.target.value })} />
                <input
                  className={input}
                  placeholder="4-digit PIN (optional)"
                  inputMode="numeric"
                  maxLength={4}
                  value={p.pin}
                  onChange={(e) => updateProfile(i, { pin: e.target.value.replace(/\D/g, '') })}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_EMOJIS.map((em) => (
                  <button
                    type="button"
                    key={em}
                    onClick={() => updateProfile(i, { avatarEmoji: em })}
                    className={`w-8 h-8 rounded-full text-base ${p.avatarEmoji === em ? 'bg-white/20 ring-2 ring-amber-400' : 'bg-white/[0.05]'}`}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AVATAR_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => updateProfile(i, { avatarColor: c })}
                    className={`w-6 h-6 rounded-full ${p.avatarColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0b0d12]' : ''}`}
                    style={{ backgroundColor: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>
          ))}
          <button type="button" className={btn.ghost} onClick={() => setProfiles((prev) => [...prev, blankProfile(prev.length)])}>
            <Plus className="w-4 h-4" /> Add another profile
          </button>
        </section>

        {error && <div className="text-sm text-red-300 text-center">{error}</div>}

        <button type="submit" disabled={!plexReady || saving} className={`${btn.primary} w-full py-3`}>
          {saving && <Loader2 className="w-4 h-4 animate-spin" />} Finish setup
        </button>
      </form>
    </div>
  );
}
