/**
 * Public identifiers of the Firebase project — not secrets. They only say which project to talk to;
 * what anyone may read or write is decided by firestore.rules.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyBk_U6RrYRutfEQqIF-uNWwz85ntk1NIfM',
  authDomain: 'rasadrodis-aabb3.firebaseapp.com',
  projectId: 'rasadrodis-aabb3',
  storageBucket: 'rasadrodis-aabb3.firebasestorage.app',
  messagingSenderId: '908059175756',
  appId: '1:908059175756:web:66379e1a48575108263de9',
};

/**
 * reCAPTCHA key for App Check — public as well. App Check lets Firebase tell requests made by
 * this site apart from scripts that merely copied the config above. The key works only on the
 * site's own domains.
 */
export const appCheckSiteKey = '6LeMQj4uAAAAAOJE0iRV3O-Yo6no3Ya6TvjgNN8E';
