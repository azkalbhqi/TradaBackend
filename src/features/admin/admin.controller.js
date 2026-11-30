import * as adminService from './admin.service.js';

export const getMyStats = async (req, res, next) => {
  try {
    const data = await adminService.getAdminStats(req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getAdminStatsById = async (req, res, next) => {
  try {
    const data = await adminService.getAdminStats(req.params.id);
    if (!data) {
      return res.status(404).json({ success: false, message: 'Admin not found' });
    }
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getAllAdminsStats = async (req, res, next) => {
  try {
    const data = await adminService.getAllAdminsStats();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getUsers = async (req, res, next) => {
  try {
    const data = await adminService.getAllUsers();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    const data = await adminService.updateUserRole(req.params.id, role, req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const data = await adminService.deleteUser(req.params.id, req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getLogs = async (req, res, next) => {
  try {
    const { admin_id, action, limit } = req.query;
    const data = await adminService.getAdminLogs({
      adminId: admin_id,
      action,
      limit,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const createUser = async (req, res, next) => {
  try {
    const { username, email, password, role } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'username, email, and password are required',
      });
    }
    const data = await adminService.createUserAccount(
      { username, email, password, role },
      req.user.id
    );
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
