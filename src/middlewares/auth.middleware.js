import supabase from '../config/supabase.js';
import prisma from '../config/prisma.js';
import { sharedCache } from '../utils/cache.js';

// Short-lived in-memory token & user caches to avoid redundant Supabase Auth/DB round-trips
const TOKEN_CACHE_TTL_MS = 60 * 1000;
const LOCAL_USER_CACHE_TTL_MS = 30 * 1000;

const verifyTokenWithCache = async (token) => {
  return sharedCache.getOrSet(
    `auth:token:${token}`,
    async () => {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data?.user) {
        return null;
      }
      return data.user;
    },
    { ttlMs: TOKEN_CACHE_TTL_MS }
  );
};

/**
 * Ensure a Supabase Auth user has a corresponding row in the Prisma User table
 * so relational foreign keys (Signal, Information) work seamlessly.
 */
export const syncLocalUser = async (supabaseUser, preferredUsername) => {
  if (!supabaseUser?.id || !supabaseUser?.email) {
    return null;
  }

  return sharedCache.getOrSet(
    `auth:local:${supabaseUser.id}`,
    async () => {
      const existingBySupabase = await prisma.user.findUnique({
        where: { supabase_id: supabaseUser.id },
      });
      if (existingBySupabase) {
        return existingBySupabase;
      }

      const existingByEmail = await prisma.user.findUnique({
        where: { email: supabaseUser.email },
      });
      if (existingByEmail) {
        return prisma.user.update({
          where: { id: existingByEmail.id },
          data: { supabase_id: supabaseUser.id },
        });
      }

      const baseUsername =
        preferredUsername ||
        supabaseUser.user_metadata?.username ||
        supabaseUser.email.split('@')[0];

      let username = baseUsername;
      const usernameTaken = await prisma.user.findUnique({ where: { username } });
      if (usernameTaken) {
        username = `${baseUsername}_${supabaseUser.id.slice(0, 6)}`;
      }

      return prisma.user.create({
        data: {
          supabase_id: supabaseUser.id,
          email: supabaseUser.email,
          username,
        },
      });
    },
    { ttlMs: LOCAL_USER_CACHE_TTL_MS }
  );
};

const extractBearerToken = (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice(7).trim();
};

export const authenticate = async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authorization Bearer token is required',
      });
    }

    const supabaseUser = await verifyTokenWithCache(token);
    if (!supabaseUser) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token',
      });
    }

    req.supabaseUser = supabaseUser;
    req.user = await syncLocalUser(supabaseUser);
    req.accessToken = token;
    next();
  } catch (error) {
    next(error);
  }
};

export const optionalAuth = async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      req.user = null;
      req.supabaseUser = null;
      return next();
    }

    const supabaseUser = await verifyTokenWithCache(token);
    if (supabaseUser) {
      req.supabaseUser = supabaseUser;
      req.user = await syncLocalUser(supabaseUser);
      req.accessToken = token;
    } else {
      req.user = null;
      req.supabaseUser = null;
    }
    next();
  } catch (error) {
    next(error);
  }
};

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required',
    });
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: `Forbidden: requires role [${allowedRoles.join(', ')}]`,
    });
  }

  next();
};
