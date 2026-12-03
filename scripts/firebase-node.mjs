// Shared by the check scripts: lets Node talk to the Firebase project the way the site does.
//
// The project's API key only accepts requests from the site's addresses, and (once App Check is
// enforced) Firestore only accepts requests carrying an App Check token. A script is neither, so:
//  - requests are sent with a localhost referrer, which the key allows for development;
//  - with APPCHECK_DEBUG_TOKEN set, that debug token is exchanged for real App Check tokens.
//    Create one in the Firebase console: App Check → Apps → ⋮ → Manage debug tokens.
//    It is a secret — keep it in your shell, never in the repo.
import { CustomProvider, initializeAppCheck } from 'firebase/app-check';

export const config = {
  apiKey: 'AIzaSyBk_U6RrYRutfEQqIF-uNWwz85ntk1NIfM',
  authDomain: 'rasadrodis-aabb3.firebaseapp.com',
  projectId: 'rasadrodis-aabb3',
  appId: '1:908059175756:web:66379e1a48575108263de9',
};

const plainFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) => {
  const headers = new Headers(
    init.headers ?? (input instanceof Request ? input.headers : undefined),
  );
  headers.set('Referer', 'http://localhost:4200/');
  return plainFetch(input, { ...init, headers });
};

const debugToken = process.env.APPCHECK_DEBUG_TOKEN;

async function exchange() {
  const url = `https://firebaseappcheck.googleapis.com/v1/projects/${config.projectId}/apps/${config.appId}:exchangeDebugToken?key=${config.apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ debug_token: debugToken }),
  });
  if (!res.ok) throw new Error(`App Check refused the debug token (${res.status})`);
  const { token, ttl } = await res.json();
  return { token, expireTimeMillis: Date.now() + parseFloat(ttl) * 1000 };
}

/** Call on every app a script creates, before using it. Does nothing without a debug token. */
export function withAppCheck(app) {
  if (debugToken) initializeAppCheck(app, { provider: new CustomProvider({ getToken: exchange }) });
  return app;
}

export const appCheckNote = debugToken
  ? 'App Check: using the debug token'
  : 'App Check: no APPCHECK_DEBUG_TOKEN set — fine until App Check is enforced';
