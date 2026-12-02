// Detects a Plex Media Server running on this same PC and reads its token,
// so setup does not require copying a token out of Plex Web by hand.
// The token stays on the server; it is never sent to browsers.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function readWindowsRegistryToken() {
  return new Promise((resolve) => {
    execFile(
      'reg',
      ['query', 'HKCU\\Software\\Plex, Inc.\\Plex Media Server', '/v', 'PlexOnlineToken'],
      { windowsHide: true, timeout: 5000 },
      (err, stdout) => {
        if (err) return resolve('');
        const match = String(stdout).match(/PlexOnlineToken\s+REG_SZ\s+(\S+)/);
        resolve(match ? match[1] : '');
      }
    );
  });
}

function readPreferencesXmlToken() {
  const candidates = [
    path.join(os.homedir(), 'Library', 'Application Support', 'Plex Media Server', 'Preferences.xml'),
    '/var/lib/plexmediaserver/Library/Application Support/Plex Media Server/Preferences.xml',
  ];
  for (const file of candidates) {
    try {
      const xml = fs.readFileSync(file, 'utf8');
      const match = xml.match(/PlexOnlineToken="([^"]+)"/);
      if (match) return match[1];
    } catch {
      // not present
    }
  }
  return '';
}

export async function detectLocalPlexToken() {
  if (process.env.PLEX_TOKEN) return process.env.PLEX_TOKEN.trim();
  if (process.platform === 'win32') {
    return readWindowsRegistryToken();
  }
  return readPreferencesXmlToken();
}
