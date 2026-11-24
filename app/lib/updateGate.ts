import { AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';

// Always land on the newest version (Ayuka 11/24). app.json keeps
// fallbackToCacheTimeout 0 (a native setting; changing it would change the
// fingerprint), so expo-updates alone opens the old bundle and applies a new
// one only on the next cold start. Instead, while the splash is still up we
// check and download ourselves, and reload into the new bundle before anyone
// sees the old one. Capped so a slow network never holds the splash long; a
// download that finishes late is applied on the next return to the app.

const LAUNCH_CAP_MS = 3000;
const RESUME_RELOAD_AFTER_MS = 60 * 1000; // a downloaded update applies on return after 1 min away
const RESUME_CHECK_AFTER_MS = 15 * 60 * 1000; // re-check after 15 min away
const RESUME_CAP_MS = 1500; // on return, only reload if it is near-instant, before they start tapping

const active = Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;
let downloaded = false;
let checking = false;

const wait = (ms: number) => new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), ms));

async function checkAndFetch(): Promise<boolean> {
  if (checking) return false;
  checking = true;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew || fetched.isRollBackToEmbedded) downloaded = true;
    return downloaded;
  } catch {
    return false;
  } finally {
    checking = false;
  }
}

async function applyNow() {
  try {
    // Cream like the splash and the app, so the swap reads as part of launch.
    await Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: '#F7F3EA', spinner: { enabled: false }, fade: true } });
  } catch {
    // Reload refused (rare): the update still applies on the next cold start.
  }
}

// Resolves when the app may show itself. If a newer bundle arrives within the
// cap the app reloads into it instead, and this never resolves for the old one.
async function launchGate(): Promise<void> {
  if (!active) return;
  const result = await Promise.race([checkAndFetch(), wait(LAUNCH_CAP_MS)]);
  if (result === true) {
    await applyNow();
    await wait(LAUNCH_CAP_MS); // reload in flight; give it a moment before giving up
  }
}

export const updateGateReady: Promise<void> = launchGate().catch(() => undefined);

if (active) {
  let backgroundedAt: number | null = null;
  AppState.addEventListener('change', (state) => {
    if (state === 'background') {
      backgroundedAt = Date.now();
      return;
    }
    if (state !== 'active' || backgroundedAt == null) return;
    const away = Date.now() - backgroundedAt;
    backgroundedAt = null;
    if (downloaded && away >= RESUME_RELOAD_AFTER_MS) {
      void applyNow();
      return;
    }
    if (away >= RESUME_CHECK_AFTER_MS) {
      // Apply right away only if it is quick; otherwise on the next return.
      void Promise.race([checkAndFetch(), wait(RESUME_CAP_MS)]).then((result) => {
        if (result === true) void applyNow();
      });
    }
  });
}
