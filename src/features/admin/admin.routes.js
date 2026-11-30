import express from 'express';
import * as adminController from './admin.controller.js';
import { authenticate, requireRole } from '../../middlewares/auth.middleware.js';

const router = express.Router();

router.use(authenticate);

// Admin's own stats (winrate, mean RR, counts)
router.get('/stats/me', requireRole('admin', 'superadmin'), adminController.getMyStats);

// Superadmin: all admins stats, user management, and admin logs
router.get('/stats', requireRole('superadmin'), adminController.getAllAdminsStats);
router.get('/stats/:id', requireRole('admin', 'superadmin'), adminController.getAdminStatsById);
router.get('/users', requireRole('superadmin'), adminController.getUsers);
router.post('/users', requireRole('superadmin'), adminController.createUser);
router.patch('/users/:id/role', requireRole('superadmin'), adminController.updateUserRole);
router.delete('/users/:id', requireRole('superadmin'), adminController.deleteUser);
router.get('/logs', requireRole('superadmin'), adminController.getLogs);

export default router;
