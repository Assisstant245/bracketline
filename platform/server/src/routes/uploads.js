'use strict';
const express = require('express');
const crypto = require('crypto'), path = require('path');
const multer = require('multer');
const { config } = require('../config');
const { requireAuth } = require('../auth');
const { bad } = require('../errors');
const isVercel = !!process.env.VERCEL;

const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

const upload = multer({
  storage: isVercel ? multer.memoryStorage() : multer.diskStorage({
    destination: config.uploadsDir,
    filename: (_req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + EXT[file.mimetype]),
  }),
  limits: { fileSize: 2.5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (EXT[file.mimetype] ? cb(null, true) : cb(bad('Only PNG, JPG, WebP or GIF images are allowed'))),
});

const r = express.Router();
r.post('/', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) throw bad('Choose an image to upload');
  if (isVercel) {
    const { put } = require('@vercel/blob');
    const blob = await put(`${crypto.randomBytes(12).toString('hex')}${EXT[req.file.mimetype]}`, req.file.buffer, {
      access: 'public',
      contentType: req.file.mimetype,
    });
    return res.status(201).json({ url: blob.url });
  }
  res.status(201).json({ url: `/uploads/${path.basename(req.file.filename)}` });
});

module.exports = r;
