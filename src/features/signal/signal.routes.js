import express from 'express';
import * as signalController from './signal.controller.js';
import { authenticate, requireRole } from '../../middlewares/auth.middleware.js';

const router = express.Router();

router.use(authenticate);

router.get('/', signalController.getSignals);
router.get('/sender/:sender_id', signalController.getSignalbySender);
router.get('/my', requireRole('admin', 'superadmin'), signalController.getMySignals);
router.get('/:id', signalController.getSignalDetail);
router.post('/', requireRole('admin', 'superadmin'), signalController.createSignal);
router.put('/:id', requireRole('admin', 'superadmin'), signalController.updateSignal);
router.delete('/:id', requireRole('admin', 'superadmin'), signalController.deleteSignal);

export default router;