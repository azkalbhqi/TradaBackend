import fs from 'fs';
import path from 'path';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

let initialized = false;
let initAttempted = false;

function loadServiceAccount() {
  const rawEnv = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawEnv) {
    try {
      return JSON.parse(rawEnv);
    } catch {
      const decoded = Buffer.from(rawEnv, 'base64').toString('utf8');
      return JSON.parse(decoded);
    }
  }

  const candidates = [
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.resolve(process.cwd(), '../docs/trada-188f9-firebase-adminsdk-fbsvc-9febdd3f56.json'),
    path.resolve(process.cwd(), 'docs/trada-188f9-firebase-adminsdk-fbsvc-9febdd3f56.json'),
    path.resolve(process.cwd(), 'firebase-adminsdk.json'),
  ].filter(Boolean);

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  }

  return null;
}

export function getFirebaseMessaging() {
  if (!initAttempted) {
    initAttempted = true;
    try {
      if (getApps().length > 0) {
        initialized = true;
      } else {
        const serviceAccount = loadServiceAccount();
        if (serviceAccount) {
          initializeApp({
            credential: cert(serviceAccount),
          });
          initialized = true;
        } else {
          console.warn(
            '[Firebase] No service account found. Set FIREBASE_SERVICE_ACCOUNT_JSON to enable push notifications.'
          );
        }
      }
    } catch (err) {
      console.error('[Firebase] Failed to initialize Admin SDK:', err.message);
    }
  }

  return initialized ? getMessaging() : null;
}
