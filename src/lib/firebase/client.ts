"use client";

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage, type FirebaseStorage } from "firebase/storage";
import { emulatorWiring } from "./emulatorWiring";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/**
 * Set only by the emulator browser suite's build (see ./emulatorWiring.ts):
 * the build-time flag AND a `demo-` project id, both checked there. Each value
 * is read as a literal `process.env.NEXT_PUBLIC_*` so Next inlines it.
 */
const emulators = emulatorWiring({
  flag: process.env.NEXT_PUBLIC_FIREBASE_EMULATORS,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  authPort: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_AUTH_PORT,
  firestorePort: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_FIRESTORE_PORT,
  storagePort: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_STORAGE_PORT,
});

let _app: FirebaseApp | undefined;
let _auth: Auth | undefined;
let _db: Firestore | undefined;
let _storage: FirebaseStorage | undefined;

export function getFirebaseApp(): FirebaseApp {
  if (_app) return _app;
  _app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return _app;
}

export function getClientAuth(): Auth {
  if (_auth) return _auth;
  _auth = getAuth(getFirebaseApp());
  if (emulators) connectAuthEmulator(_auth, `http://${emulators.host}:${emulators.authPort}`, { disableWarnings: true });
  return _auth;
}

export function getClientDb(): Firestore {
  if (_db) return _db;
  _db = getFirestore(getFirebaseApp());
  if (emulators) connectFirestoreEmulator(_db, emulators.host, emulators.firestorePort);
  return _db;
}

export function getClientStorage(): FirebaseStorage {
  if (_storage) return _storage;
  _storage = getStorage(getFirebaseApp());
  if (emulators) connectStorageEmulator(_storage, emulators.host, emulators.storagePort);
  return _storage;
}
