import React, { createContext, useCallback, useContext, useState } from 'react';

export interface PlaybackQueueItem {
  ratingKey: string;
  title?: string;
  subtitle?: string;
  startFromBeginning?: boolean;
}

export interface PlayerRequest {
  ratingKey: string;
  startFromBeginning?: boolean;
  queue?: PlaybackQueueItem[];
  queueIndex?: number;
  onProgressUpdated?: () => void;
}

interface PlayerContextValue {
  activePlayback: PlayerRequest | null;
  playMedia: (req: PlayerRequest) => void;
  closePlayer: () => void;
  notifyProgressUpdated: () => void;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [activePlayback, setActivePlayback] = useState<PlayerRequest | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const bumpDataVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const playMedia = useCallback((req: PlayerRequest) => {
    setActivePlayback(req);
  }, []);

  const closePlayer = useCallback(() => {
    setActivePlayback((prev) => {
      prev?.onProgressUpdated?.();
      return null;
    });
    setDataVersion((v) => v + 1);
  }, []);

  const notifyProgressUpdated = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  return (
    <PlayerContext.Provider
      value={{
        activePlayback,
        playMedia,
        closePlayer,
        notifyProgressUpdated,
        dataVersion,
        bumpDataVersion,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
