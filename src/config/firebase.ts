import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth, type Auth } from 'firebase/auth';
// Metro resolves firebase/auth to the react-native build which exports getReactNativePersistence;
// TypeScript uses the web types so we cast here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { getReactNativePersistence } = require('firebase/auth') as { getReactNativePersistence: any };
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getDatabase } from 'firebase/database';
import AsyncStorage from '@react-native-async-storage/async-storage';

const firebaseConfig = {
  apiKey: "AIzaSyC04V8o8eqFk5xWAGL8PIq67wM8LAtIe94",
  authDomain: "openchair-aa352.firebaseapp.com",
  databaseURL: "https://openchair-aa352-default-rtdb.firebaseio.com",
  projectId: "openchair-aa352",
  storageBucket: "openchair-aa352.firebasestorage.app",
  messagingSenderId: "671424760890",
  appId: "1:671424760890:web:3886cc22e5267e40a2b903"
};

// Prevent re-initialization on hot reload
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Auth with AsyncStorage persistence so sessions survive app restarts.
// Try/catch guards against initializeAuth being called twice on hot reload.
let auth: Auth;
try {
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch {
  auth = getAuth(app);
}

const db = getFirestore(app);
const storage = getStorage(app);
const rtdb = getDatabase(app);

export { app, auth, db, storage, rtdb };
