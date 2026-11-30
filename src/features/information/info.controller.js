import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import * as infoService from './info.service.js';
import { recordAdminLog } from '../admin/admin.service.js';
import { supabaseAdmin } from '../../config/supabase.js';

const ALLOWED_IMAGE_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
const STORAGE_BUCKET = 'information-images';

const normalizeImageUrl = (rawUrl) => {
  if (rawUrl === undefined) return undefined;
  if (rawUrl === null) return null;
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return null;
  if (!/^https?:\/\/.+/i.test(trimmed)) {
    const err = new Error('image_url must be a valid http:// or https:// URL');
    err.statusCode = 400;
    throw err;
  }
  return trimmed;
};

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
    const { title, body, image_url } = req.body; 
    
    // Safety check: Kalau middleware auth belum jalan, req.user bakal undefined
    const sender_id = req.user ? req.user.id : null; 

    if (!title || !body) {
      return res.status(400).json({ 
        success: false, 
        message: 'Title and body are required' 
      });
    }

    const normalizedImageUrl = normalizeImageUrl(image_url);

    const newInfo = await infoService.createInformation({ 
      title, 
      body, 
      image_url: normalizedImageUrl ?? null,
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

    const { title, body, image_url } = req.body;
    const normalizedImageUrl = normalizeImageUrl(image_url);
    const data = await infoService.updateInformation(id, {
      title,
      body,
      ...(normalizedImageUrl !== undefined ? { image_url: normalizedImageUrl } : {}),
      sender_id: existing.sender_id,
    });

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

export const uploadInfoImage = async (req, res, next) => {
  try {
    const { dataUrl, base64, mimeType } = req.body || {};

    let resolvedMime = mimeType;
    let resolvedBase64 = base64;

    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).json({ success: false, message: 'Invalid image dataUrl format' });
      }
      resolvedMime = match[1].toLowerCase();
      resolvedBase64 = match[2];
    }

    const ext = ALLOWED_IMAGE_MIME[String(resolvedMime || '').toLowerCase()];
    if (!ext || !resolvedBase64) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported or missing image. Allowed types: JPEG, PNG, WEBP, GIF.',
      });
    }

    const buffer = Buffer.from(resolvedBase64, 'base64');
    if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
      return res.status(400).json({
        success: false,
        message: 'Image size must be between 1 byte and 5MB.',
      });
    }

    const fileName = `${crypto.randomUUID()}.${ext}`;

    // Prefer Supabase Storage if service role client is configured
    if (supabaseAdmin) {
      try {
        const { data: buckets } = await supabaseAdmin.storage.listBuckets();
        const exists = buckets?.some((b) => b.name === STORAGE_BUCKET);
        if (!exists) {
          await supabaseAdmin.storage.createBucket(STORAGE_BUCKET, { public: true });
        }

        const storagePath = `info/${fileName}`;
        const { error: uploadError } = await supabaseAdmin.storage
          .from(STORAGE_BUCKET)
          .upload(storagePath, buffer, {
            contentType: resolvedMime,
            upsert: false,
          });

        if (!uploadError) {
          const { data: publicData } = supabaseAdmin.storage
            .from(STORAGE_BUCKET)
            .getPublicUrl(storagePath);

          if (publicData?.publicUrl) {
            return res.status(201).json({
              success: true,
              data: { url: publicData.publicUrl, storage: 'supabase' },
            });
          }
        }
      } catch (storageErr) {
        console.warn('Supabase Storage upload failed, falling back to local disk:', storageErr.message);
      }
    }

    // Fallback: save to local uploads/information directory
    const uploadDir = path.resolve('uploads', 'information');
    await fs.mkdir(uploadDir, { recursive: true });
    await fs.writeFile(path.join(uploadDir, fileName), buffer);

    const publicUrl = `${req.protocol}://${req.get('host')}/uploads/information/${fileName}`;
    return res.status(201).json({
      success: true,
      data: { url: publicUrl, storage: 'local' },
    });
  } catch (error) {
    next(error);
  }
};