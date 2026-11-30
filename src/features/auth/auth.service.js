import supabase, { supabaseAdmin } from '../../config/supabase.js';
import { syncLocalUser } from '../../middlewares/auth.middleware.js';

const createAuthError = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

export const register = async ({ email, password, username }) => {
  let authUser = null;
  let session = null;

  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username },
    });
    if (error) {
      throw createAuthError(error.message, error.status || 400);
    }
    authUser = data.user;

    const signIn = await supabase.auth.signInWithPassword({ email, password });
    if (!signIn.error) {
      session = signIn.data.session;
    }
  } else {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username },
      },
    });
    if (error) {
      throw createAuthError(error.message, error.status || 400);
    }
    authUser = data.user;
    session = data.session;
  }

  const localUser = authUser
    ? await syncLocalUser(authUser, username)
    : null;

  return {
    user: localUser,
    supabaseUser: authUser,
    session,
  };
};

export const login = async ({ email, password }) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw createAuthError(error.message, error.status || 401);
  }

  const localUser = data.user ? await syncLocalUser(data.user) : null;

  return {
    user: localUser,
    supabaseUser: data.user,
    session: data.session,
  };
};

export const refreshSession = async (refreshToken) => {
  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });

  if (error) {
    throw createAuthError(error.message, error.status || 401);
  }

  return {
    user: data.user ? await syncLocalUser(data.user) : null,
    session: data.session,
  };
};

export const logout = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw createAuthError(error.message, error.status || 400);
  }
  return true;
};
