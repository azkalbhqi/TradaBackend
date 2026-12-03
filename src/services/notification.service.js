import prisma from '../config/prisma.js';
import { getFirebaseMessaging } from '../config/firebase.js';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export async function registerDeviceToken({ userId, token, platform = 'android' }) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) {
    const err = new Error('token is required');
    err.statusCode = 400;
    throw err;
  }

  return prisma.deviceToken.upsert({
    where: { token: cleanToken },
    update: {
      user_id: userId,
      platform: String(platform || 'android').toLowerCase(),
    },
    create: {
      user_id: userId,
      token: cleanToken,
      platform: String(platform || 'android').toLowerCase(),
    },
  });
}

export async function removeDeviceToken(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return;
  await prisma.deviceToken.deleteMany({
    where: { token: cleanToken },
  });
}

export async function sendPushToAll({ title, body, data = {} }) {
  const messaging = getFirebaseMessaging();
  if (!messaging) return;

  try {
    const rows = await prisma.deviceToken.findMany({
      select: { token: true },
    });
    if (rows.length === 0) return;

    const tokens = rows.map((r) => r.token);
    const stringData = Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, String(v ?? '')])
    );

    const invalidTokens = [];
    const batchSize = 500;

    for (let i = 0; i < tokens.length; i += batchSize) {
      const batch = tokens.slice(i, i + batchSize);
      const response = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title, body },
        data: stringData,
        android: {
          priority: 'high',
          notification: {
            channelId: 'trada_alerts',
            sound: 'default',
          },
        },
        apns: {
          payload: {
            aps: {
              sound: 'default',
            },
          },
        },
      });

      response.responses.forEach((res, idx) => {
        if (!res.success && INVALID_TOKEN_CODES.has(res.error?.code)) {
          invalidTokens.push(batch[idx]);
        }
      });
    }

    if (invalidTokens.length > 0) {
      await prisma.deviceToken.deleteMany({
        where: { token: { in: invalidTokens } },
      });
    }
  } catch (err) {
    console.error('[FCM] Push broadcast failed:', err.message);
  }
}

