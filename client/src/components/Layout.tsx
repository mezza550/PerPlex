import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Clock,
  Film,
  Home,
  ListVideo,
  LogOut,
  Search,
  Settings,
  Tv,
  Users,
} from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { user, libraries, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const movieLib = libraries.find((l) => l.type === 'movie');
  const showLib = libraries.find((l) => l.type === 'show');

  const handleSwitchProfile = async () => {
    setProfileMenuOpen(false);
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#0b0d12] text-zinc-100 flex">
      {/* Desktop / iPad Landscape Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#10131b] border-r border-white/[0.06] z-30">
        <div className="px-6 py-5 flex items-center gap-3">
          <Link to="/" className="flex items-center gap-3 group">
            <Logo className="w-9 h-9 shrink-0" />
            <div>
              <div className="text-lg font-bold tracking-tight text-white">PerPlex</div>
              <div className="text-[11px] text-zinc-500 -mt-0.5">Home Cinema</div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
          <SidebarLink to="/" icon={<Home className="w-5 h-5" />} label="Home" end />
          <SidebarLink to="/search" icon={<Search className="w-5 h-5" />} label="Search" />

          {libraries.length > 0 && (
            <div className="pt-5 pb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Libraries
            </div>
          )}
          {libraries.map((lib) => (
            <SidebarLink
              key={lib.key}
              to={`/library/${lib.key}`}
              icon={lib.type === 'movie' ? <Film className="w-5 h-5" /> : <Tv className="w-5 h-5" />}
              label={lib.title}
            />
          ))}

          <div className="pt-5 pb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Personal
          </div>
          <SidebarLink to="/lists" icon={<Bookmark className="w-5 h-5" />} label="Watchlist & Playlists" />
          <SidebarLink to="/history" icon={<Clock className="w-5 h-5" />} label="Watch History" />
          <SidebarLink to="/settings" icon={<Settings className="w-5 h-5" />} label="Settings" />
        </nav>

        {user && (
          <div className="p-3 border-t border-white/[0.06]">
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.03] border border-white/[0.05]">
              <Link to="/settings" className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-base shrink-0 shadow-inner"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.avatarEmoji}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{user.displayName}</div>
                  <div className="text-[11px] text-zinc-400 capitalize">{user.role}</div>
                </div>
              </Link>
              <button
                onClick={handleSwitchProfile}
                title="Switch Profile"
                className="p-2 rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-white/[0.06] transition"
              >
                <Users className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-30 safe-top bg-[#0b0d12]/85 backdrop-blur-xl border-b border-white/[0.06]">
          <div className="h-14 px-4 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5">
              <Logo className="w-8 h-8 shrink-0" />
              <span className="font-bold text-base tracking-tight text-white">PerPlex</span>
            </Link>

            <div className="flex items-center gap-2">
              <Link
                to="/history"
                className={`p-2 rounded-full transition ${
                  location.pathname === '/history'
                    ? 'bg-amber-500/20 text-amber-400'
                    : 'text-zinc-400 hover:text-white'
                }`}
                aria-label="Watch History"
              >
                <Clock className="w-5 h-5" />
              </Link>

              {user && (
                <div className="relative">
                  <button
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-sm ring-2 ring-white/10"
                    style={{ backgroundColor: user.avatarColor }}
                    aria-label="Profile Menu"
                  >
                    {user.avatarEmoji}
                  </button>
                  {profileMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setProfileMenuOpen(false)}
                      />
                      <div className="absolute right-0 mt-2 w-52 rounded-2xl bg-[#161a24] border border-white/10 shadow-2xl py-2 z-50">
                        <div className="px-4 py-2 border-b border-white/[0.06]">
                          <div className="text-sm font-semibold text-white truncate">
                            {user.displayName}
                          </div>
                          <div className="text-xs text-zinc-400">@{user.username}</div>
                        </div>
                        <Link
                          to="/history"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-200 hover:bg-white/[0.06]"
                        >
                          <Clock className="w-4 h-4 text-zinc-400" />
                          Watch History
                        </Link>
                        <Link
                          to="/settings"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-200 hover:bg-white/[0.06]"
                        >
                          <Settings className="w-4 h-4 text-zinc-400" />
                          Settings
                        </Link>
                        <button
                          onClick={handleSwitchProfile}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-amber-400 hover:bg-white/[0.06] text-left"
                        >
                          <LogOut className="w-4 h-4" />
                          Switch Profile
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 pb-24 lg:pb-12">
          <Outlet />
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#10131b]/95 backdrop-blur-xl border-t border-white/[0.08] safe-bottom">
          <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
            <MobileTab to="/" icon={<Home className="w-5 h-5" />} label="Home" end />
            <MobileTab
              to={movieLib ? `/library/${movieLib.key}` : '/search'}
              icon={<Film className="w-5 h-5" />}
              label="Movies"
            />
            <MobileTab
              to={showLib ? `/library/${showLib.key}` : '/search'}
              icon={<Tv className="w-5 h-5" />}
              label="TV"
            />
            <MobileTab to="/lists" icon={<ListVideo className="w-5 h-5" />} label="Lists" />
            <MobileTab to="/search" icon={<Search className="w-5 h-5" />} label="Search" />
          </div>
        </nav>
      </div>
    </div>
  );
}

function SidebarLink({
  to,
  icon,
  label,
  end,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
          isActive
            ? 'bg-amber-500/15 text-amber-400'
            : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
        }`
      }
    >
      {icon}
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

function MobileTab({
  to,
  icon,
  label,
  end,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
          isActive ? 'text-amber-400' : 'text-zinc-400'
        }`
      }
    >
      {icon}
      <span>{label}</span>
    </NavLink>
  );
}
