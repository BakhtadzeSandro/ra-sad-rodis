// Checks that the Firebase project is ready for the app:
// anonymous sign-in works and the security rules from firestore.rules are live.
// usage: node scripts/check-firebase.mjs
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { doc, getDoc, getFirestore, terminate } from 'firebase/firestore';

const app = initializeApp({
  apiKey: 'AIzaSyBk_U6RrYRutfEQqIF-uNWwz85ntk1NIfM',
  authDomain: 'rasadrodis-aabb3.firebaseapp.com',
  projectId: 'rasadrodis-aabb3',
  appId: '1:908059175756:web:66379e1a48575108263de9',
});

let ok = true;
const report = (name, pass, detail = '') => {
  ok &&= pass;
  console.log(`${pass ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

try {
  await signInAnonymously(getAuth(app));
  report('anonymous sign-in', true);
} catch (err) {
  report('anonymous sign-in', false, err.code ?? String(err));
}

const db = getFirestore(app);
if (getAuth(app).currentUser) {
  try {
    await getDoc(doc(db, 'codes', 'ZZZZZZ'));
    report('rules: an invite code can be looked up', true);
  } catch (err) {
    report('rules: an invite code can be looked up', false, err.code ?? String(err));
  }
  try {
    await getDoc(doc(db, 'packs', 'someone-elses-pack'));
    // a missing pack has no owner, so the rules must refuse it
    report("rules: other people's packs are refused", false, 'the read was allowed');
  } catch (err) {
    report("rules: other people's packs are refused", err.code === 'permission-denied', err.code);
  }
}

await terminate(db);
process.exit(ok ? 0 : 1);
