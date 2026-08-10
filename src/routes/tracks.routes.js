const express = require('express');
const db = require('../db');
const serveAudioRange = require('../utils/serveAudioRange');
const publicTrack = require('../utils/publicTrack');

const router = express.Router();

// GET /api/tracks?category=&series=
router.get('/', (req, res) => {
  const { category, series } = req.query;
  let list = db.TRACKS;
  if (category) list = list.filter((t) => t.category === category);
  if (series) list = list.filter((t) => t.seriesTitle === series);
  res.set('Cache-Control', 'public, max-age=120');
  res.json({ count: list.length, items: list.map(publicTrack) });
});

// GET /api/tracks/:id  (شامل چپترهای داخل فایل - برای فایل‌های ترکیبی چند سوره)
router.get('/:id', (req, res) => {
  const track = db.tracksById.get(req.params.id);
  if (!track) return res.status(404).json({ error: 'فایل صوتی یافت نشد' });

  const chaptersInTrack = db.CHAPTERS.filter((c) => c.trackId === track.id).map((c) => {
    const surah = db.SURAHS.find((s) => s.number === c.surahNumber);
    return {
      surahNumber: c.surahNumber,
      surahName: surah ? surah.name : null,
      startTime: c.startTime,
      endTime: c.endTime,
      episodeLabel: c.episodeLabel || null,
      versesRange: c.versesRange || null,
    };
  });

  res.set('Cache-Control', 'public, max-age=300');
  res.json({ ...publicTrack(track), chapters: chaptersInTrack });
});

// GET /api/tracks/:id/stream  (پخش استریمینگ زنده با پشتیبانی Range - بدون دانلود کامل پیش از پخش)
router.get('/:id/stream', (req, res) => {
  const track = db.tracksById.get(req.params.id);
  if (!track) return res.status(404).json({ error: 'فایل صوتی یافت نشد' });
  serveAudioRange(req, res, track.audioFilePath, { mimeType: track.audioMimeType });
});

// GET /api/tracks/:id/download  (دانلود قابل‌ازسرگیری - مشابه تلگرام: با هدر Range از همان بایت ادامه می‌دهد)
router.get('/:id/download', (req, res) => {
  const track = db.tracksById.get(req.params.id);
  if (!track) return res.status(404).json({ error: 'فایل صوتی یافت نشد' });
  const ext = track.audioFilePath.slice(track.audioFilePath.lastIndexOf('.'));
  serveAudioRange(req, res, track.audioFilePath, { attachmentName: `${track.title}${ext}`, mimeType: track.audioMimeType });
});

module.exports = router;
