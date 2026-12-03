import prisma from '../../config/prisma.js';
import { supabase } from '../../config/supabase.js';
import { sharedCache } from '../../utils/cache.js';
import { sendPushToAll } from '../../services/notification.service.js';

const INFO_CACHE_TTL_MS = 30 * 1000;

const DEFAULT_INFO_IMAGE_URL =
  process.env.DEFAULT_INFO_IMAGE_URL ||
  supabase.storage.from('default').getPublicUrl('TRADA.png').data?.publicUrl ||
  null;

const formatInformation = (info) => ({
  ...info,
  image_url: info.image_url || DEFAULT_INFO_IMAGE_URL,
  sender: info.sender ? info.sender.username : 'System',
});

const invalidateInfoCache = () => {
  sharedCache.invalidatePrefix('info:');
  sharedCache.invalidatePrefix('admin:stats:');
};

export const getAllInformation = async () => {
  return sharedCache.getOrSet(
    'info:all',
    async () => {
      const result = await prisma.information.findMany({
        orderBy: { created_at: 'desc' },
        include: {
          sender: {
            select: { username: true }
          }
        }
      });

      return result.map(formatInformation);
    },
    { ttlMs: INFO_CACHE_TTL_MS }
  );
};

export const getInformationById = async (id) => {
  const numericId = parseInt(id);
  return sharedCache.getOrSet(
    `info:id:${numericId}`,
    async () => {
      const info = await prisma.information.findUnique({
        where: { id: numericId },
        include: {
          sender: {
            select: { username: true }
          }
        }
      });

      if (!info) return null;
      return formatInformation(info);
    },
    { ttlMs: INFO_CACHE_TTL_MS }
  );
};

export const createInformation = async (data) => {
  const created = await prisma.information.create({
    data: {
      title: data.title,
      body: data.body, // Sesuai nama kolom di schema.prisma
      image_url: data.image_url || null,
      sender_id: data.sender_id || null // Kalau 0, Prisma PostgreSQL bisa error FK
    }
  });
  invalidateInfoCache();
  await sendPushToAll({
    title: 'New TRADA Information',
    body: created.title,
    data: {
      type: 'information',
      info_id: created.id,
    },
  });
  return created;
};

export const getNewInformation = async () => {
  return sharedCache.getOrSet(
    'info:new',
    async () => {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      sevenDaysAgo.setHours(0, 0, 0, 0);

      const result = await prisma.information.findMany({
        where: {
          created_at: {
            gte: sevenDaysAgo,
          },
        },
        orderBy: { created_at: 'desc' },
        include: {
          sender: {
            select: { username: true },
          },
        },
      });

      return result.map(formatInformation);
    },
    { ttlMs: INFO_CACHE_TTL_MS }
  );
};

export const deleteInformation = async (id) => {
  const deleted = await prisma.information.delete({
    where: { id: parseInt(id) }
  });
  invalidateInfoCache();
  return deleted;
};

export const updateInformation = async (id, data) => {
  const updated = await prisma.information.update({
    where: { id: parseInt(id) },
    data: {
      title: data.title,
      body: data.body,
      ...(data.image_url !== undefined ? { image_url: data.image_url || null } : {}),
      sender_id: data.sender_id || null
    }
  });
  invalidateInfoCache();
  return updated;
};
