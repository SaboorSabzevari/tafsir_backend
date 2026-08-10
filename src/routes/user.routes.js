const express = require('express');
const db = require('../db');

const router = express.Router();

function deviceIdOf(req) {
  return req.header('x-device-id') || 'anonymous';
}

// GET /api/downloads -> لیست شناسه‌ی فایل‌های صوتیِ دانلودشده‌ی این دستگاه (برای همگام‌سازی چند دستگاهی اختیاری)
router.get('/downloads', (req, res) => {
  const set = db.getDeviceSet(db.downloadsStore, deviceIdOf(req));
  res.json({ trackIds: Array.from(set) });
});

// POST /api/downloads/:trackId
router.post('/downloads/:trackId', (req, res) => {
  const { trackId } = req.params;
  if (!db.tracksById.has(trackId)) return res.status(404).json({ error: 'فایل صوتی یافت نشد' });
  const set = db.getDeviceSet(db.downloadsStore, deviceIdOf(req));
  set.add(trackId);
  res.json({ trackId, downloaded: true });
});

// DELETE /api/downloads/:trackId
router.delete('/downloads/:trackId', (req, res) => {
  const { trackId } = req.params;
  const set = db.getDeviceSet(db.downloadsStore, deviceIdOf(req));
  set.delete(trackId);
  res.json({ trackId, downloaded: false });
});

module.exports = router;
