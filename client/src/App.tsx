import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { usePlayer } from './context/PlayerContext';
import Layout from './components/Layout';
import { MediaMenuProvider } from './components/MediaMenu';
import Player from './components/Player';
import { Spinner } from './components/ui';
import Setup from './pages/Setup';
import Login from './pages/Login';
import Home from './pages/Home';
import Library from './pages/Library';
import MediaDetail from './pages/MediaDetail';
import ShowDetail from './pages/ShowDetail';
import Search from './pages/Search';
import History from './pages/History';
import Lists from './pages/Lists';
import PlaylistDetail from './pages/PlaylistDetail';
import Settings from './pages/Settings';

export default function App() {
  const { loading, setupComplete, user } = useAuth();
  const { activePlayback } = usePlayer();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!setupComplete) {
    return (
      <Routes>
        <Route path="*" element={<Setup />} />
      </Routes>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <MediaMenuProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="library/:sectionId" element={<Library />} />
          <Route path="movie/:ratingKey" element={<MediaDetail />} />
          <Route path="episode/:ratingKey" element={<MediaDetail />} />
          <Route path="show/:ratingKey" element={<ShowDetail />} />
          <Route path="search" element={<Search />} />
          <Route path="history" element={<History />} />
          <Route path="lists" element={<Lists />} />
          <Route path="playlist/:id" element={<PlaylistDetail />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      {activePlayback && <Player key={activePlayback.ratingKey + (activePlayback.queueIndex ?? '')} />}
    </MediaMenuProvider>
  );
}
