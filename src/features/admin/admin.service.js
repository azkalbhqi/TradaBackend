import prisma from '../../config/prisma.js';
import supabase, { supabaseAdmin } from '../../config/supabase.js';
import { sharedCache } from '../../utils/cache.js';

const STATS_CACHE_TTL_MS = 30 * 1000;

export const recordAdminLog = async ({
  adminId,
  action,
  targetType,
  targetId = null,
  details = null,
}) => {
  if (!adminId) return null;
  try {
    return await prisma.adminLog.create({
      data: {
        admin_id: adminId,
        action,
        target_type: targetType,
        target_id: targetId ? Number(targetId) : null,
        details: typeof details === 'string' ? details : details ? JSON.stringify(details) : null,
      },
    });
  } catch (error) {
    console.error('Failed to record admin log:', error.message);
    return null;
  }
};

export const calculateSignalStats = (signals) => {
  const totalSignals = signals.length;
  let activeSignals = 0;
  let runningSignals = 0;
  let profitSignals = 0;
  let lossSignals = 0;
  let cancelledSignals = 0;
  let rrSum = 0;
  let rrCount = 0;

  for (const s of signals) {
    switch (s.status) {
      case 'active': activeSignals += 1; break;
      case 'running': runningSignals += 1; break;
      case 'profit': profitSignals += 1; break;
      case 'loss': lossSignals += 1; break;
      case 'cancelled': cancelledSignals += 1; break;
    }

    const entry = Number(s.entry_price);
    const sl = Number(s.sl_price);
    const tp = Number(s.tp_price);
    if (Number.isFinite(entry) && Number.isFinite(sl) && Number.isFinite(tp)) {
      const risk = Math.abs(entry - sl);
      const reward = Math.abs(tp - entry);
      if (risk > 0) {
        rrSum += reward / risk;
        rrCount += 1;
      }
    }
  }

  const closedCount = profitSignals + lossSignals;
  const winrate = closedCount > 0 ? Number(((profitSignals / closedCount) * 100).toFixed(2)) : 0;
  const meanRR = rrCount > 0 ? Number((rrSum / rrCount).toFixed(2)) : 0;

  return {
    totalSignals,
    activeSignals,
    runningSignals,
    profitSignals,
    lossSignals,
    cancelledSignals,
    winrate,
    meanRR,
  };
};

export const getAdminStats = async (adminId) => {
  return sharedCache.getOrSet(
    `admin:stats:${adminId}`,
    async () => {
      const user = await prisma.user.findUnique({
        where: { id: Number(adminId) },
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          signals: {
            select: { status: true, entry_price: true, sl_price: true, tp_price: true },
          },
          _count: {
            select: { informations: true },
          },
        },
      });

      if (!user) return null;

      return {
        admin: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
        },
        infoCount: user._count.informations,
        ...calculateSignalStats(user.signals),
      };
    },
    { ttlMs: STATS_CACHE_TTL_MS }
  );
};

export const getAllAdminsStats = async () => {
  return sharedCache.getOrSet(
    'admin:stats:all',
    async () => {
      const admins = await prisma.user.findMany({
        where: {
          role: { in: ['admin', 'superadmin'] },
        },
        orderBy: { created_at: 'asc' },
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          signals: {
            select: { status: true, entry_price: true, sl_price: true, tp_price: true },
          },
          _count: {
            select: { informations: true },
          },
        },
      });

      return admins.map((u) => ({
        admin: {
          id: u.id,
          username: u.username,
          email: u.email,
          role: u.role,
        },
        infoCount: u._count.informations,
        ...calculateSignalStats(u.signals),
      }));
    },
    { ttlMs: STATS_CACHE_TTL_MS }
  );
};

export const getAllUsers = async () => {
  const users = await prisma.user.findMany({
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      created_at: true,
      signals: true,
      _count: {
        select: {
          signals: true,
          informations: true,
          admin_logs: true,
        },
      },
    },
  });

  return users.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    created_at: u.created_at,
    signalCount: u._count.signals,
    infoCount: u._count.informations,
    logCount: u._count.admin_logs,
    stats: calculateSignalStats(u.signals),
  }));
};

export const updateUserRole = async (targetUserId, newRole, actorId) => {
  const validRoles = ['superadmin', 'admin', 'user'];
  if (!validRoles.includes(newRole)) {
    const err = new Error(`Invalid role. Allowed: ${validRoles.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  const updated = await prisma.user.update({
    where: { id: Number(targetUserId) },
    data: { role: newRole },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      created_at: true,
    },
  });

  await recordAdminLog({
    adminId: actorId,
    action: 'UPDATE_USER_ROLE',
    targetType: 'User',
    targetId: updated.id,
    details: { username: updated.username, newRole },
  });

  return updated;
};

export const deleteUser = async (targetUserId, actorId) => {
  if (Number(targetUserId) === Number(actorId)) {
    const err = new Error('You cannot delete your own account');
    err.statusCode = 400;
    throw err;
  }

  const deleted = await prisma.user.delete({
    where: { id: Number(targetUserId) },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
    },
  });

  await recordAdminLog({
    adminId: actorId,
    action: 'DELETE_USER',
    targetType: 'User',
    targetId: deleted.id,
    details: { username: deleted.username, email: deleted.email },
  });

  return deleted;
};

export const getAdminLogs = async ({ adminId, action, limit = 100 } = {}) => {
  const where = {};
  if (adminId) where.admin_id = Number(adminId);
  if (action) where.action = action;

  return prisma.adminLog.findMany({
    where,
    take: Math.min(Number(limit) || 100, 500),
    orderBy: { created_at: 'desc' },
    include: {
      admin: {
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
        },
      },
    },
  });
};

export const createUserAccount = async (
  { username, email, password, role = 'user' },
  actorId
) => {
  const validRoles = ['superadmin', 'admin', 'user'];
  if (!validRoles.includes(role)) {
    const err = new Error(`Invalid role. Allowed: ${validRoles.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  let authUser = null;
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username },
    });
    if (error) {
      const err = new Error(error.message);
      err.statusCode = error.status || 400;
      throw err;
    }
    authUser = data.user;
  } else {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { username } },
    });
    if (error) {
      const err = new Error(error.message);
      err.statusCode = error.status || 400;
      throw err;
    }
    authUser = data.user;
  }

  const created = await prisma.user.upsert({
    where: { email },
    update: {
      supabase_id: authUser?.id || undefined,
      username,
      role,
    },
    create: {
      supabase_id: authUser?.id || null,
      username,
      email,
      role,
    },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      created_at: true,
    },
  });

  await recordAdminLog({
    adminId: actorId,
    action: 'CREATE_USER',
    targetType: 'User',
    targetId: created.id,
    details: { username: created.username, email: created.email, role: created.role },
  });

  return created;
};
