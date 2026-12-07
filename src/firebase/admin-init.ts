import { initializeApp, getApps, getApp, App } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getStorage, Storage } from 'firebase-admin/storage';

const demoProject = process.env.VIDYA_LOCAL_DEMO_PROJECT;
if (demoProject && (demoProject !== 'demo-vidya-rc2' || process.env.NODE_ENV === 'production' ||
    process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:9081' ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099')) {
  throw new Error('The RC2 demo project requires both loopback emulators and development mode.');
}
let adminApp: App;

if (getApps().length === 0) {
  adminApp = initializeApp({
    projectId: demoProject || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_STORAGE_BUCKET,
  });
} else {
  adminApp = getApp();
}

// Target the custom Firestore named database "vidyaeducaredatabase"
const adminDb: Firestore = getFirestore(adminApp, "vidyaeducaredatabase");
const adminAuth: Auth = getAuth(adminApp);
const adminStorage: Storage = getStorage(adminApp);

export const adminProjectId = adminApp.options.projectId;
export { adminDb, adminAuth, adminStorage };
