# PerPlex setup guide

This guide takes you from nothing to watching your Plex movies and shows on your phone. It covers:

1. [What you need from Plex](#1-what-you-need-from-plex)
2. [Install PerPlex on a computer](#2-install-perplex-on-a-computer) (Windows, macOS, or Linux)
3. [First-time setup](#3-first-time-setup)
4. [Open PerPlex on phones, tablets, and TVs](#4-open-perplex-on-phones-tablets-and-tvs)
5. [The Android app (optional)](#5-the-android-app-optional)
6. [Keep it running, update, back up, or remove it](#6-keep-it-running-update-back-up-or-remove-it)
7. [Troubleshooting](#7-troubleshooting)

**How the pieces fit together:** Plex Media Server holds your movies and TV shows. PerPlex is a small server that runs on a computer in your home, usually the same one that runs Plex. It talks to Plex and serves a web app on port `32410`. Phones, tablets, and browsers on your Wi-Fi open that web app. Your Plex token stays on the PerPlex computer, so the phones never see it.

```text
Phone / tablet / browser  --Wi-Fi-->  PerPlex (port 32410)  -->  Plex Media Server (port 32400)
```

PerPlex is built for a home network. Don't expose it to the internet. See [Known gaps](README.md#known-gaps) for the reasons.

---

## 1. What you need from Plex

### Plex Media Server, installed and signed in

1. Install Plex Media Server from [plex.tv/media-server-downloads](https://www.plex.tv/media-server-downloads/) if you haven't already.
2. Open Plex Web and sign in with your Plex account so the server is linked to it.
3. Add at least one **Movies** or **TV Shows** library. PerPlex skips music and photo libraries.
4. Check that Plex is running: on the Plex computer, open `http://127.0.0.1:32400/web` in a browser. Plex Web should load.

You don't need Plex Pass or Plex's Remote Access. A few features depend on what your Plex server provides. For example, **Skip intro** only appears when Plex has intro markers for an episode, and Plex creates those on servers with Plex Pass.

### Where PerPlex will run

The easiest setup is to run PerPlex **on the same computer as Plex, under the same user account**. PerPlex can then find the Plex token by itself, and setup is a couple of clicks.

PerPlex can also run on a different computer on your network. In that case you need:

- the Plex computer's local IP address, for example `192.168.1.50`, so the Plex address is `http://192.168.1.50:32400`
- your Plex token (next section)

### Your Plex token (only if PerPlex can't find it)

PerPlex finds the token automatically when Plex runs on the same computer and the same user account:

- **Windows:** from the Plex entry in the Windows registry
- **macOS:** from Plex's `Preferences.xml` in your Library folder
- **Linux:** from `/var/lib/plexmediaserver/.../Preferences.xml`. That file usually belongs to the `plex` user, so detection often fails on Linux and you'll paste the token instead.

To find the token by hand:

1. Open Plex Web and sign in.
2. Open any movie or episode.
3. Click the **⋯** (more) button, then **Get Info**.
4. Click **View XML**. A new browser tab opens with an XML page.
5. In that tab's address bar, find `X-Plex-Token=` near the end of the URL. Copy the value after the `=`. It's a string of about 20 letters, numbers, and symbols.

Treat the token like a password. It gives full access to your Plex account.

---

## 2. Install PerPlex on a computer

**Requirement: Node.js 22.18 or newer.** PerPlex uses the SQLite database built into Node.js, which older versions don't have.

Pick your operating system:

- [Windows](#windows)
- [macOS](#macos)
- [Linux](#linux)

### Windows

**Step 1: Install Node.js.**

Download the **LTS** installer from [nodejs.org](https://nodejs.org/) and run it with the default options. Or, in PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS
```

Close PowerShell, open a new PowerShell window, and check the version. It should print `v22.18.0` or higher:

```powershell
node -v
```

**Step 2: Download PerPlex.**

Either:

- On the [GitHub page](https://github.com/mezza550/PerPlex), click **Code**, then **Download ZIP**. Extract it to a folder such as `C:\PerPlex`.
- Or, if you have Git:

  ```powershell
  git clone https://github.com/mezza550/PerPlex.git C:\PerPlex
  ```

**Step 3: Start PerPlex.**

Open PowerShell in the PerPlex folder and run the start script:

```powershell
cd C:\PerPlex
```

```powershell
powershell -ExecutionPolicy Bypass -File .\start-perplex.ps1
```

Windows blocks downloaded PowerShell scripts by default. `-ExecutionPolicy Bypass` allows this one script for this one run and doesn't change your system settings.

The first run installs packages and builds the web app, which takes a few minutes. npm may print warnings about "install scripts" (for example `esbuild`); you can ignore them. When PerPlex is ready, it prints something like:

```text
  ================================================
   PerPlex Media Server is running!
  ================================================
   Local PC:   http://localhost:32410
   Phones/TV:  http://192.168.1.100:32410  (Wi-Fi)
  ================================================
```

Keep this window open. Closing it stops PerPlex. To start it automatically instead, see [Start automatically on Windows](#start-automatically-on-windows).

**Step 4: Let phones through the Windows firewall.**

Windows Firewall blocks other devices until port `32410` is allowed. Open PowerShell **as administrator** (right-click PowerShell, then **Run as administrator**) and run:

```powershell
New-NetFirewallRule -DisplayName "PerPlex" -Direction Inbound -Protocol TCP -LocalPort 32410 -Profile Private -Action Allow
```

This only opens the port on private networks. Make sure Windows treats your home network as **Private**: go to **Settings > Network & internet**, open your Wi-Fi or Ethernet connection, and choose **Private network**.

Now go to [First-time setup](#3-first-time-setup).

### macOS

**Step 1: Install Node.js.** Download the **LTS** installer from [nodejs.org](https://nodejs.org/), or with Homebrew:

```bash
brew install node
```

Check the version (`v22.18.0` or higher):

```bash
node -v
```

**Step 2: Download PerPlex.** Download the ZIP from the [GitHub page](https://github.com/mezza550/PerPlex) (**Code > Download ZIP**) and unzip it, or clone it:

```bash
git clone https://github.com/mezza550/PerPlex.git ~/PerPlex
```

**Step 3: Install, build, and start:**

```bash
cd ~/PerPlex
npm run install:all
npm run build
npm start
```

Keep the Terminal window open while you use PerPlex. If macOS asks whether `node` may accept incoming network connections, click **Allow** so phones can connect.

Now go to [First-time setup](#3-first-time-setup).

### Linux

**Step 1: Install Node.js 22.18 or newer.** Distribution packages are often older. One option is [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install --lts
node -v
```

**Step 2: Download, install, build, and start:**

```bash
git clone https://github.com/mezza550/PerPlex.git ~/PerPlex
cd ~/PerPlex
npm run install:all
npm run build
npm start
```

If PerPlex can't read the Plex token (common on Linux, see [section 1](#your-plex-token-only-if-perplex-cant-find-it)), either paste it during setup or start PerPlex with the token set:

```bash
PLEX_TOKEN=your-token-here npm start
```

If you use `ufw`, allow phones to connect:

```bash
sudo ufw allow 32410/tcp
```

Now go to [First-time setup](#3-first-time-setup). To run PerPlex at boot, see [Run at boot on Linux](#run-at-boot-on-linux).

### Settings you can change

Set these as environment variables before starting PerPlex:

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `32410` | Port PerPlex listens on |
| `HOST` | `0.0.0.0` | Network interfaces to listen on (all of them by default) |
| `PERPLEX_DB_PATH` | `data/perplex.db` | Where PerPlex stores profiles, history, and settings |
| `PLEX_TOKEN` | (none) | Use this Plex token instead of detecting one |
| `PERPLEX_ALLOW_REMOTE_SETUP` | (off) | Set to `1` to allow first-time setup from another device |

---

## 3. First-time setup

Do this **on the computer running PerPlex**. Until setup is finished, PerPlex refuses setup requests from other devices, because setup can read the local Plex token and creates the admin profile. If you can't open a browser on that computer (for example, PerPlex runs in Docker or on a headless server), start PerPlex once with `PERPLEX_ALLOW_REMOTE_SETUP=1`, finish setup, then restart it without that setting.

1. Open `http://localhost:32410` in a browser on the PerPlex computer. You'll see **Set up PerPlex**.

2. **Connect to Plex.**
   - If you see **Found on this PC** with your server's name and libraries, PerPlex has found Plex and its token. Go to the next step.
   - Otherwise, or if Plex runs on another computer, click **Use a different server or token**. Enter the Plex address (`http://127.0.0.1:32400` for the same computer, or `http://<Plex computer IP>:32400`) and your [Plex token](#your-plex-token-only-if-perplex-cant-find-it), then click **Test connection**. Your libraries should appear.

3. **Create profiles.** Each person gets their own watch history, resume points, My List, and playlists.
   - The first profile is the **admin**. It can change the Plex connection and manage other profiles. Enter a name, a username, and a password of at least 4 characters. A 4-digit PIN is optional. The admin profile always signs in with its PIN or password.
   - Fill in more profiles, or click **Add another profile**. For these, a PIN is optional. A profile without a PIN opens with one tap, which suits kids and shared TVs.

4. Click **Finish setup**. PerPlex signs you in as the admin and shows your home screen.

You can change all of this later in **Settings** while signed in as the admin. Changing the Plex address there requires that server's token.

---

## 4. Open PerPlex on phones, tablets, and TVs

1. Connect the device to the **same Wi-Fi network** as the PerPlex computer. Guest networks often block devices from reaching each other, so use your main network.
2. Open the **Phones/TV** address that PerPlex printed when it started, for example `http://192.168.1.100:32410`. Typing just the IP address won't work; include `http://` and `:32410`.
   - Don't have the address? On a Windows PerPlex computer, run `ipconfig` and look for **IPv4 Address** under your Wi-Fi or Ethernet adapter. On macOS, see **System Settings > Wi-Fi > Details**. Then add `:32410`.
3. Choose your profile.

### Add it to the home screen

- **iPhone or iPad:** open the address in **Safari**, tap **Share**, then **Add to Home Screen**. It opens full screen, like an app.
- **Android:** open the address in **Chrome**, tap the **⋮** menu, then **Add to Home screen** (on some phones it's **Install app**). PerPlex uses plain `http` on your home network, so Android may add a shortcut that opens in Chrome instead of a full-screen app. It works the same either way.
- **TVs and other devices:** any modern browser on your network can open the address. Smart TV browsers vary in which video formats they play. From an iPhone or iPad, you can also use **AirPlay** in the PerPlex player to send video to an Apple TV.

### Keep the address from changing

Your router may give the PerPlex computer a new IP address after a restart, which breaks home-screen shortcuts. In your router's settings, look for **DHCP reservation** (sometimes called "static lease" or "address reservation") and reserve the computer's current address.

---

## 5. The Android app (optional)

**Most people don't need this.** On Android, the best experience is the web app from [section 4](#4-open-perplex-on-phones-tablets-and-tvs): it has profiles, watch history, resume, My List, and playlists.

The `app/` folder contains an earlier, separate **Android prototype**. It works differently from the web app:

- It connects **straight to Plex** (port `32400`), not to PerPlex, so it doesn't use PerPlex profiles, history, or lists.
- You type your Plex token into the phone, and it's stored there.
- It's a simple browser and player: list libraries, open folders, shows, and seasons, and play a video.

There's no prebuilt download, so you build the app file (an APK) yourself and install it on the phone. It needs **Android 8.0 or newer**.

### Step 1: Build the APK

**Option A: Android Studio (easiest)**

1. Install [Android Studio](https://developer.android.com/studio). It includes the Java runtime and Android SDK the build needs.
2. Open Android Studio, choose **Open**, and select the PerPlex folder (the top-level folder that contains `settings.gradle`).
3. Wait for Gradle to finish syncing. The first sync downloads build tools and can take several minutes. If Android Studio offers to install a missing SDK platform or accept licenses, accept.
4. Build the APK: **Build > Build App Bundle(s) / APK(s) > Build APK(s)**. In newer Android Studio versions this is **Build > Generate App Bundles or APKs > Generate APKs**.
5. When it finishes, click **locate** in the notification. The file is `app/build/outputs/apk/debug/app-debug.apk`.

**Option B: Command line**

You need **JDK 17** (set `JAVA_HOME` to it) and the **Android SDK** (Android Studio installs it to `%LOCALAPPDATA%\Android\Sdk` on Windows and `~/Library/Android/sdk` on macOS).

1. Tell the build where the SDK is. Either set the `ANDROID_HOME` environment variable to the SDK folder, or create a file named `local.properties` in the PerPlex folder containing one line, for example:

   ```text
   sdk.dir=C\:\\Users\\YOUR-NAME\\AppData\\Local\\Android\\Sdk
   ```

   (On macOS: `sdk.dir=/Users/YOUR-NAME/Library/Android/sdk`.) This file is personal to your computer and isn't committed to Git.

2. Build. On Windows:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build-local.ps1
   ```

   On macOS or Linux:

   ```bash
   ./gradlew assembleDebug
   ```

   The first build downloads Gradle and the Android build plugin, so it needs internet access and takes a few minutes. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

### Step 2: Install the APK on the phone

**Option A: Copy the file to the phone**

1. Copy `app-debug.apk` to the phone: over a USB cable, through Google Drive, or by emailing it to yourself.
2. On the phone, open the file (for example in the **Files** app).
3. Android asks you to allow installing apps from that source. Tap **Settings**, turn on **Allow from this source**, and go back.
4. Tap **Install**. Google Play Protect may warn that the app is from an unknown developer; choose to install anyway. You built it yourself, so this is expected.

**Option B: Install over USB with adb**

1. On the phone, turn on developer mode: open **Settings > About phone** and tap **Build number** seven times. (On Samsung phones, it's under **About phone > Software information**.)
2. In **Settings > Developer options**, turn on **USB debugging**.
3. Connect the phone with a USB **data** cable. When the phone asks to allow USB debugging from this computer, tap **Allow**.
4. Install with `adb`, which comes with the Android SDK in `platform-tools`. On Windows:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r .\app\build\outputs\apk\debug\app-debug.apk
   ```

   On macOS (on Linux, the SDK is usually in `~/Android/Sdk`):

   ```bash
   ~/Library/Android/sdk/platform-tools/adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

   It prints `Success` when done. (`-r` replaces an older copy if one is installed.)

### Step 3: Connect the app to Plex

1. Make sure the phone is on the same Wi-Fi as the Plex computer.
2. Open **PerPlex** on the phone.
3. In **Plex server URL**, enter your **Plex** address with port `32400`, for example `http://192.168.1.50:32400`. Replace the example address that's filled in. Note that this is Plex's port, not PerPlex's `32410`.
4. In **Plex token**, paste your [Plex token](#your-plex-token-only-if-perplex-cant-find-it).
5. Tap **Connect**. Your libraries appear. Tap to open a library, show, or season, and tap a video to play it. Use **Back** to go up a level and **Stop** to end playback.
6. The **Transcode** switch (on by default) asks Plex to convert the video into a format the phone can play. Turning it off plays the original file directly, which is lighter on the Plex computer but fails for some formats.

If **Connect** fails, check that the phone can reach Plex: open `http://<Plex computer IP>:32400/web` in the phone's browser. If that doesn't load, the Plex computer's firewall is blocking port `32400`. The Plex installer normally adds a firewall rule for it.

---

## 6. Keep it running, update, back up, or remove it

### Start automatically on Windows

To start PerPlex in the background every time you sign in to Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
```

This registers a scheduled task named **PerPlex** that runs hidden and writes output to `data\perplex.log`. To remove it:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1 -Remove
```

To stop a PerPlex instance that's running in the background:

```powershell
Get-NetTCPConnection -LocalPort 32410 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess }
```

### Run at boot on Linux

One way is a systemd service. This is an example; change `User`, the paths, and the Node location (`which node`) to match your system. Save it as `/etc/systemd/system/perplex.service`:

```ini
[Unit]
Description=PerPlex
After=network-online.target

[Service]
User=YOUR-USER
WorkingDirectory=/home/YOUR-USER/PerPlex
ExecStart=/usr/bin/node server/index.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Then enable and start it:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now perplex
```

### Update to a newer version

1. Stop PerPlex.
2. Get the new code: run `git pull` in the PerPlex folder, or download the new ZIP and copy its files over the old ones. Keep your `data` folder.
3. Reinstall packages and rebuild the web app:

   ```bash
   npm run install:all
   npm run build
   ```

   (On Windows, `start-perplex.ps1` only builds the first time, so run these two commands after every update.)
4. Start PerPlex again.

### Back up

Everything PerPlex stores is in the `data` folder: `perplex.db` (profiles, watch history, lists, settings, and the Plex token), plus `perplex.db-wal` and `perplex.db-shm` while it's running. Stop PerPlex, then copy the `data` folder somewhere safe. Keep the backup private, since it contains the Plex token.

### Remove PerPlex

1. On Windows, remove the autostart task if you added it (see above), and remove the firewall rule from an administrator PowerShell:

   ```powershell
   Remove-NetFirewallRule -DisplayName "PerPlex"
   ```

2. Stop PerPlex and delete the PerPlex folder.
3. Remove the Android app from the phone if you installed it.

PerPlex doesn't change anything in Plex, so Plex is unaffected.

---

## 7. Troubleshooting

**"running scripts is disabled on this system"**
Run the script with `powershell -ExecutionPolicy Bypass -File .\start-perplex.ps1` as shown in the [Windows steps](#windows).

**"node is not recognized" or "No such built-in module: node:sqlite"**
Node.js isn't installed, the window was opened before it was installed, or the version is too old. Open a new window and run `node -v`; you need `v22.18.0` or newer.

**"address already in use" (`EADDRINUSE`)**
PerPlex is already running (for example from the autostart task), or another program uses port `32410`. Open `http://localhost:32410` to check, or start PerPlex on another port with the `PORT` setting.

**The setup page says "Finish setup on the computer running PerPlex"**
You opened setup from another device. Open `http://localhost:32410` on the PerPlex computer, or see [First-time setup](#3-first-time-setup) for `PERPLEX_ALLOW_REMOTE_SETUP`.

**Setup can't find Plex, or the connection test fails**
- Check that Plex is running: `http://127.0.0.1:32400/web` should load on the Plex computer.
- Check the address and port. Plex uses `32400`.
- "Plex rejected the token (HTTP 401)" means the token is wrong or out of date. Copy a fresh one ([section 1](#your-plex-token-only-if-perplex-cant-find-it)).
- If Plex's **Settings > Network > Secure connections** is set to **Required**, Plex may refuse PerPlex's plain `http` connection. Setting it to **Preferred** usually fixes this.

**A phone can't open PerPlex**
- Use the full address, including `http://` and `:32410`.
- Check that the phone is on the same Wi-Fi as the PerPlex computer, not a guest network.
- On Windows, check the [firewall rule](#windows) and that the network is set to **Private**.
- A VPN on the PerPlex computer can block local devices even with the firewall rule. Add `node.exe` (usually `C:\Program Files\nodejs\node.exe`) to the VPN's split-tunnel or bypass list, or turn off the VPN, then try again.
- The computer's IP address may have changed. Check the address PerPlex printed, and consider a [DHCP reservation](#keep-the-address-from-changing).

**Videos buffer or won't play**
In the player, open **Playback settings** and pick a lower quality. That makes Plex convert the video into something smaller and more widely supported. Transcoding happens on the Plex computer, so a slow computer may struggle with large 4K files.

**Forgot the admin password**
There's no reset link yet. If another profile is also an admin, sign in with it and set a new password in **Settings > Profiles**. Otherwise, stop PerPlex, move the `data` folder somewhere safe, start PerPlex, and run setup again. That starts with fresh profiles and history.
