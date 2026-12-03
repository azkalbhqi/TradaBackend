import prisma from '../../config/prisma.js';
import { sharedCache } from '../../utils/cache.js';
import { sendPushToAll } from '../../services/notification.service.js';

const SIGNAL_CACHE_TTL_MS = 30 * 1000;

const formatSignal = (info) => ({
  ...info,
  sender: info.sender ? info.sender.username : 'System',
});

const invalidateSignalCache = () => {
  sharedCache.invalidatePrefix('signal:');
  sharedCache.invalidatePrefix('admin:stats:');
};

export const getAllSignal = async () => {
  return sharedCache.getOrSet(
    'signal:all',
    async () => {
      const result = await prisma.signal.findMany({
        orderBy: { created_at: 'desc' },
        include: {
          sender: {
            select: { username: true }
          }
        }
      });

      return result.map(formatSignal);
    },
    { ttlMs: SIGNAL_CACHE_TTL_MS }
  );
};

export const getSignalsByUserId = async (userId) => {
  const numericUserId = Number(userId);
  return sharedCache.getOrSet(
    `signal:user:${numericUserId}`,
    async () => {
      const result = await prisma.signal.findMany({
        where: { sender_id: numericUserId },
        orderBy: { created_at: 'desc' },
        include: {
          sender: {
            select: { username: true }
          }
        }
      });

      return result.map(formatSignal);
    },
    { ttlMs: SIGNAL_CACHE_TTL_MS }
  );
};

export const getSignalById = async (id) => {
  const numericId = parseInt(id);
  return sharedCache.getOrSet(
    `signal:id:${numericId}`,
    async () => {
      const info = await prisma.signal.findUnique({
        where: { id: numericId },
        include: {
          sender: {
            select: { username: true }
          }
        }
      });

      if (!info) return null;
      return formatSignal(info);
    },
    { ttlMs: SIGNAL_CACHE_TTL_MS }
  );
};

export const createSignal = async (data) => {
  const created = await prisma.signal.create({
    data: {
      id: undefined, // Biarkan Prisma yang generate ID
      symbol: data.symbol, // Ganti dari symbol_id ke symbol (string)
      type: data.type,
      entry_price: data.entry_price,
      sl_price: data.sl_price,
      tp_price: data.tp_price,
      status: data.status || 'active',
      sender_id: data.sender_id || null // Kalau 0, Prisma PostgreSQL bisa error FK
    }
  });
  invalidateSignalCache();
  await sendPushToAll({
    title: `New ${String(created.type || '').toUpperCase()} Signal: ${created.symbol}`,
    body: `Entry ${created.entry_price} • TP ${created.tp_price} • SL ${created.sl_price}`,
    data: {
      type: 'signal',
      signal_id: created.id,
      symbol: created.symbol,
    },
  });
  return created;
};

export const updateSignal = async (id, data) => {
  const updated = await prisma.signal.update({
    where: { id: parseInt(id) },
    data: {
      symbol: data.symbol, // Ganti dari symbol_id ke symbol (string)
      type: data.type,
      entry_price: data.entry_price,
      sl_price: data.sl_price,
      tp_price: data.tp_price,
      status: data.status
    }
  });
  invalidateSignalCache();
  return updated;
};

export const deleteSignal = async (id) => {
  const deleted = await prisma.signal.delete({
    where: { id: parseInt(id) }
  });
  invalidateSignalCache();
  return deleted;
};