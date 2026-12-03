import React, { useEffect, useState } from 'react';
import { Loader2, LogOut, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import type { User } from '../types';
import { AVATAR_COLORS, AVATAR_EMOJIS } from '../utils/format';
import { btn, input } from '../components/ui';

function Card({ title, children, description }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-5">
      <h2 className="text-base font-semibold text-white">{title}</h2>
      {description && <p className="text-xs text-zinc-400 mt-1">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Status({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return <div className={`mt-3 text-sm ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>{msg.text}</div>;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export default function Settings() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  return (
    <div className="px-4 lg:px-8 pt-5 pb-10 max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <button
          className={btn.secondary}
          onClick={async () => {
            await logout();
            navigate('/');
          }}
        >
          <LogOut className="w-4 h-4" /> Switch profile
        </button>
      </div>
      <ProfileCard user={user} onSaved={setUser} />
      <PlaybackCard user={user} onSaved={setUser} />
      <SecurityCard user={user} onSaved={setUser} />
      {user.role === 'admin' && <UsersCard currentUserId={user.id} />}
      {user.role === 'admin' && <PlexCard />}
    </div>
  );
}

function ProfileCard({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [emoji, setEmoji] = useState(user.avatarEmoji);
  const [color, setColor] = useState(user.avatarColor);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    try {
      const r = await apiFetch<{ user: User }>('/api/auth/me/preferences', {
        method: 'PUT',
        json: { displayName, avatarEmoji: emoji, avatarColor: color },
      });
      onSaved(r.user);
      setMsg({ ok: true, text: 'Saved.' });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
  };

  return (
    <Card title="Profile">
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-3xl" style={{ backgroundColor: color }}>
          {emoji}
        </div>
        <input className={`${input} max-w-xs`} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {AVATAR_EMOJIS.map((em) => (
          <button key={em} onClick={() => setEmoji(em)} className={`w-9 h-9 rounded-full text-lg ${emoji === em ? 'bg-white/20 ring-2 ring-amber-400' : 'bg-white/[0.05]'}`}>
            {em}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {AVATAR_COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            className={`w-7 h-7 rounded-full ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0b0d12]' : ''}`}
            style={{ backgroundColor: c }}
            aria-label={`Color ${c}`}
          />
        ))}
      </div>
      <button className={`${btn.primary} mt-4`} onClick={save}>
        Save profile
      </button>
      <Status msg={msg} />
    </Card>
  );
}

function PlaybackCard({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const save = async (patch: Partial<User>) => {
    const r = await apiFetch<{ user: User }>('/api/auth/me/preferences', { method: 'PUT', json: patch });
    onSaved(r.user);
  };
  const select = 'px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white';
  return (
    <Card title="Playback" description="These apply to your profile on every device.">
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-4">
          <span className="text-sm text-zinc-200">Default quality</span>
          <select className={select} value={user.defaultQuality} onChange={(e) => save({ defaultQuality: e.target.value as User['defaultQuality'] })}>
            <option value="original">Original</option>
            <option value="1080p">1080p (12 Mbps)</option>
            <option value="720p">720p (4 Mbps)</option>
            <option value="480p">480p (1.5 Mbps)</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-4">
          <span className="text-sm text-zinc-200">Autoplay next episode</span>
          <input type="checkbox" className="w-5 h-5 accent-amber-500" checked={user.autoplayNext} onChange={(e) => save({ autoplayNext: e.target.checked })} />
        </label>
      </div>
    </Card>
  );
}

function SecurityCard({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const call = async (body: Record<string, unknown>, okText: string) => {
    try {
      const r = await apiFetch<{ user: User }>('/api/auth/me/security', { method: 'PUT', json: body });
      onSaved(r.user);
      setMsg({ ok: true, text: okText });
      setCurrentPassword('');
      setNewPassword('');
      setPin('');
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
  };

  return (
    <Card title="Sign-in" description={user.hasPin ? 'Your profile is locked with a PIN.' : 'Your profile opens with a tap. Add a PIN to lock it.'}>
      <div className="grid sm:grid-cols-2 gap-2">
        <input className={input} type="password" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
        <input className={input} type="password" placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
      </div>
      <button className={`${btn.secondary} mt-3`} disabled={!currentPassword || !newPassword} onClick={() => call({ currentPassword, newPassword }, 'Password changed.')}>
        Change password
      </button>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <input
          className={`${input} max-w-[10rem]`}
          inputMode="numeric"
          maxLength={4}
          placeholder="New 4-digit PIN"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        />
        <button className={btn.secondary} disabled={pin.length !== 4} onClick={() => call({ pin }, 'PIN saved.')}>
          {user.hasPin ? 'Change PIN' : 'Set PIN'}
        </button>
        {user.hasPin && (
          <button className={btn.ghost} onClick={() => call({ removePin: true }, 'PIN removed.')}>
            Remove PIN
          </button>
        )}
      </div>
      <Status msg={msg} />
    </Card>
  );
}

interface UserDraft {
  id?: number;
  username: string;
  displayName: string;
  password: string;
  pin: string;
  role: 'admin' | 'member';
  avatarEmoji: string;
  avatarColor: string;
}

function UsersCard({ currentUserId }: { currentUserId: number }) {
  const [users, setUsers] = useState<User[]>([]);
  const [draft, setDraft] = useState<UserDraft | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => apiFetch<{ users: User[] }>('/api/auth/users').then((d) => setUsers(d.users));
  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    if (!draft) return;
    try {
      if (draft.id) {
        await apiFetch(`/api/auth/users/${draft.id}`, {
          method: 'PUT',
          json: {
            displayName: draft.displayName,
            role: draft.role,
            avatarEmoji: draft.avatarEmoji,
            avatarColor: draft.avatarColor,
            ...(draft.password ? { password: draft.password } : {}),
            ...(draft.pin ? { pin: draft.pin } : {}),
          },
        });
      } else {
        await apiFetch('/api/auth/users', { method: 'POST', json: draft });
      }
      setDraft(null);
      setMsg({ ok: true, text: 'Saved.' });
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
  };

  const remove = async (u: User) => {
    if (!window.confirm(`Delete ${u.displayName}'s profile? Their history, My List, and playlists are deleted too.`)) return;
    try {
      await apiFetch(`/api/auth/users/${u.id}`, { method: 'DELETE' });
      load();
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    }
  };

  return (
    <Card title="Profiles" description="Admin only. Each profile has its own history, progress, My List, and playlists.">
      <div className="divide-y divide-white/[0.06]">
        {users.map((u) => (
          <div key={u.id} className="py-2.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full flex items-center justify-center" style={{ backgroundColor: u.avatarColor }}>
              {u.avatarEmoji}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm text-white">{u.displayName}</div>
              <div className="text-xs text-zinc-500">
                @{u.username} · {u.role}
                {u.hasPin ? ' · PIN' : ''}
              </div>
            </div>
            <button
              className="p-2 text-zinc-400 hover:text-white"
              aria-label="Edit"
              onClick={() =>
                setDraft({ id: u.id, username: u.username, displayName: u.displayName, password: '', pin: '', role: u.role, avatarEmoji: u.avatarEmoji, avatarColor: u.avatarColor })
              }
            >
              <Pencil className="w-4 h-4" />
            </button>
            {u.id !== currentUserId && (
              <button className="p-2 text-zinc-400 hover:text-red-300" aria-label="Delete" onClick={() => remove(u)}>
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>

      {draft ? (
        <div className="mt-4 rounded-xl bg-black/20 border border-white/[0.06] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-white">{draft.id ? `Edit ${draft.displayName}` : 'New profile'}</div>
            <button onClick={() => setDraft(null)} className="p-1 text-zinc-400" aria-label="Cancel">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <input className={input} placeholder="Name" value={draft.displayName} onChange={(e) => setDraft({ ...draft, displayName: e.target.value })} />
            <input
              className={input}
              placeholder="Username"
              disabled={Boolean(draft.id)}
              autoCapitalize="none"
              value={draft.username}
              onChange={(e) => setDraft({ ...draft, username: e.target.value.replace(/\s/g, '') })}
            />
            <input className={input} type="password" placeholder={draft.id ? 'New password (optional)' : 'Password'} value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} />
            <input
              className={input}
              inputMode="numeric"
              maxLength={4}
              placeholder={draft.id ? 'New PIN (optional)' : 'PIN (optional)'}
              value={draft.pin}
              onChange={(e) => setDraft({ ...draft, pin: e.target.value.replace(/\D/g, '') })}
            />
            <select className={input} value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value as UserDraft['role'] })}>
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {AVATAR_EMOJIS.map((em) => (
              <button key={em} onClick={() => setDraft({ ...draft, avatarEmoji: em })} className={`w-8 h-8 rounded-full ${draft.avatarEmoji === em ? 'bg-white/20 ring-2 ring-amber-400' : 'bg-white/[0.05]'}`}>
                {em}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setDraft({ ...draft, avatarColor: c })}
                className={`w-6 h-6 rounded-full ${draft.avatarColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0b0d12]' : ''}`}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
          <button className={`${btn.primary} mt-2`} onClick={save} disabled={!draft.username || (!draft.id && draft.password.length < 4)}>
            Save
          </button>
        </div>
      ) : (
        <button
          className={`${btn.ghost} mt-3`}
          onClick={() =>
            setDraft({ username: '', displayName: '', password: '', pin: '', role: 'member', avatarEmoji: AVATAR_EMOJIS[users.length % AVATAR_EMOJIS.length], avatarColor: AVATAR_COLORS[users.length % AVATAR_COLORS.length] })
          }
        >
          <Plus className="w-4 h-4" /> Add profile
        </button>
      )}
      <Status msg={msg} />
    </Card>
  );
}

function PlexCard() {
  const [plexUrl, setPlexUrl] = useState('');
  const [tokenPreview, setTokenPreview] = useState('');
  const [plexToken, setPlexToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    apiFetch<{ plexUrl: string; tokenPreview: string }>('/api/setup/plex-settings').then((d) => {
      setPlexUrl(d.plexUrl);
      setTokenPreview(d.tokenPreview);
    });
  }, []);

  const save = async (useDetectedToken = false) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiFetch<{ serverName: string }>('/api/setup/plex-settings', {
        method: 'PUT',
        json: { plexUrl, plexToken, useDetectedToken },
      });
      setMsg({ ok: true, text: `Connected to ${r.serverName}.` });
      setPlexToken('');
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Plex connection" description="Admin only. The token stays on the PerPlex server and is never sent to phones. A new server address needs that server's token.">
      <div className="space-y-2">
        <input className={input} value={plexUrl} onChange={(e) => setPlexUrl(e.target.value)} placeholder="http://127.0.0.1:32400" />
        <input
          className={input}
          type="password"
          autoComplete="off"
          value={plexToken}
          onChange={(e) => setPlexToken(e.target.value)}
          placeholder={tokenPreview ? `Current token ${tokenPreview} (leave blank to keep)` : 'Plex token'}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btn.primary} onClick={() => save(false)} disabled={busy}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save and test
        </button>
        <button className={btn.secondary} onClick={() => save(true)} disabled={busy}>
          Re-read token from this PC
        </button>
      </div>
      <Status msg={msg} />
    </Card>
  );
}
