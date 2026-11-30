import * as infoService from './info.service.js';
import { recordAdminLog } from '../admin/admin.service.js';

export const getAllInfos = async (req, res, next) => {
  try {
    const data = await infoService.getAllInformation();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getNewInfos = async (req, res, next) => {
  try {
    const data = await infoService.getNewInformation();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const getInfoDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    const data = await infoService.getInformationById(id);
    
    if (!data) {
      return res.status(404).json({ success: false, message: 'Information not found' });
    }
    
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const createInfo = async (req, res, next) => {
  try {
    // Sesuaikan sama input yang masuk dari Postman
    const { title, body } = req.body; 
    
    // Safety check: Kalau middleware auth belum jalan, req.user bakal undefined
    const sender_id = req.user ? req.user.id : null; 

    if (!title || !body) {
      return res.status(400).json({ 
        success: false, 
        message: 'Title and body are required' 
      });
    }

    const newInfo = await infoService.createInformation({ 
      title, 
      body, 
      sender_id 
    });

    await recordAdminLog({
      adminId: sender_id,
      action: 'CREATE_INFO',
      targetType: 'Information',
      targetId: newInfo.id,
      details: { title: newInfo.title },
    });

    res.status(201).json({ success: true, data: newInfo });
  } catch (error) {
    next(error);
  }
};

export const deleteInfo = async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await infoService.getInformationById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Information not found' });
    }
    if (req.user?.role === 'admin' && existing.sender_id && existing.sender_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: you can only delete your own information' });
    }

    const data = await infoService.deleteInformation(id);

    await recordAdminLog({
      adminId: req.user?.id,
      action: 'DELETE_INFO',
      targetType: 'Information',
      targetId: Number(id),
      details: { title: existing.title },
    });

    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const updateInfo = async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await infoService.getInformationById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Information not found' });
    }
    if (req.user?.role === 'admin' && existing.sender_id && existing.sender_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Forbidden: you can only update your own information' });
    }

    const { title, body } = req.body;
    const data = await infoService.updateInformation(id, { title, body, sender_id: existing.sender_id });

    await recordAdminLog({
      adminId: req.user?.id,
      action: 'UPDATE_INFO',
      targetType: 'Information',
      targetId: data.id,
      details: { title: data.title },
    });

    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};