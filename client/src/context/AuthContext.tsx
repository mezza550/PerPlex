import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../api';
import type { LibrarySection, User } from '../types';

interface AuthContextValue {
  loading: boolean;
  setupComplete: boolean;
  user: User | null;
  libraries: LibrarySection[];
  refreshMe: () => Promise<void>;
  refreshLibraries: () => Promise<void>;
  setUser: (user: User | null) => void;
  setSetupComplete: (done: boolean) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [setupComplete, setSetupComplete] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [libraries, setLibraries] = useState<LibrarySection[]>([]);

  const refreshLibraries = useCallback(async () => {
    try {
      const data = await apiFetch<{ libraries: LibrarySection[] }>('/api/libraries');
      setLibraries(data.libraries || []);
    } catch {
      setLibraries([]);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<{ setupComplete: boolean; user: User | null }>('/api/auth/me');
      setSetupComplete(data.setupComplete);
      setUser(data.user);
      if (data.user) {
        refreshLibraries();
      } else {
        setLibraries([]);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshLibraries]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setLibraries([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loading,
        setupComplete,
        user,
        libraries,
        refreshMe,
        refreshLibraries,
        setUser,
        setSetupComplete,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
