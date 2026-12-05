/**
 * Template for `firebase-config.ts`, which is kept out of the repository. `npm install` copies
 * this file there when it is missing; with these placeholders the app builds and demo mode works.
 * For the real project, replace the values — `npx firebase-tools apps:sdkconfig WEB` prints them.
 *
 * They are identifiers of the Firebase project, not secrets: every visitor's browser receives
 * them. What anyone may read or write is decided by firestore.rules.
 */
export const firebaseConfig = {
  apiKey: 'your-api-key',
  authDomain: 'your-project-id.firebaseapp.com',
  projectId: 'your-project-id',
  // the chat's database (Firebase console → Realtime Database shows its address)
  databaseURL: 'https://your-project-id-default-rtdb.europe-west1.firebasedatabase.app',
  storageBucket: 'your-project-id.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000000000',
  measurementId: 'G-XXXXXXXXXX',
};

/**
 * reCAPTCHA Enterprise key for App Check (Firebase console → App Check → Apps). App Check lets
 * Firebase tell requests made by this site apart from scripts that merely copied the config
 * above. The key works only on the site's own domains.
 */
export const appCheckSiteKey = 'your-recaptcha-site-key';
