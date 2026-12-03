import * as authService from './auth.service.js';
import * as notificationService from '../../services/notification.service.js';

export const register = async (req, res, next) => {
  try {
    const { email, password, username } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'email and password are required',
      });
    }

    const result = await authService.register({ email, password, username });
    res.status(201).json({
      success: true,
      message: result.session
        ? 'Registration successful'
        : 'Registration successful. Please check your email to confirm your account.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'email and password are required',
      });
    }

    const result = await authService.login({ email, password });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const refresh = async (req, res, next) => {
  try {
    const { refresh_token } = req.body;
    if (!refresh_token) {
      return res.status(400).json({
        success: false,
        message: 'refresh_token is required',
      });
    }

    const result = await authService.refreshSession(refresh_token);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const logout = async (req, res, next) => {
  try {
    await authService.logout();
    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      data: {
        user: req.user,
        supabaseUser: req.supabaseUser,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const registerDeviceToken = async (req, res, next) => {
  try {
    const { token, platform } = req.body;
    const saved = await notificationService.registerDeviceToken({
      userId: req.user.id,
      token,
      platform,
    });
    res.status(200).json({
      success: true,
      data: saved,
    });
  } catch (error) {
    next(error);
  }
};

export const removeDeviceToken = async (req, res, next) => {
  try {
    const { token } = req.body || {};
    await notificationService.removeDeviceToken(token);
    res.status(200).json({
      success: true,
      message: 'Device token removed',
    });
  } catch (error) {
    next(error);
  }
};
