import express from 'express';
import * as infoController from './info.controller.js';
import { authenticate, requireRole } from '../../middlewares/auth.middleware.js';

const router = express.Router();

router.use(authenticate);

router.get('/', infoController.getAllInfos);
router.get('/new', infoController.getNewInfos);
router.get('/:id', infoController.getInfoDetail);
router.post('/', requireRole('admin', 'superadmin'), infoController.createInfo);
router.put('/:id', requireRole('admin', 'superadmin'), infoController.updateInfo);
router.delete('/:id', requireRole('admin', 'superadmin'), infoController.deleteInfo);

export default router;