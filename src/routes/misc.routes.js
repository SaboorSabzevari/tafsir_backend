const express = require('express');
const db = require('../db');

const router = express.Router();

// GET /api/teacher
router.get('/teacher', (req, res) => {
  res.set('Cache-Control', 'public, max-age=600');
  res.json(db.TEACHER);
});

// GET /api/contact
router.get('/contact', (req, res) => {
  res.set('Cache-Control', 'public, max-age=600');
  res.json({ items: db.CONTACTS });
});

/**
 * GET /api/search?q=&revelation=&hasAudio=&page=&pageSize=
 * جستجوی پیشرفته با امتیازدهی (تطابق کامل > شروع با عبارت > شامل عبارت) + فیلتر و صفحه‌بندی.
 */
router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  const { revelation, hasAudio } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, parseInt(req.query.pageSize, 10) || 20));

  if (!q) return res.json({ query: q, total: 0, page, pageSize, totalPages: 1, items: [] });

  const qLower = q.toLowerCase();
  let scored = db.SURAHS.map((s) => {
    let score = 0;
    if (s.name === q) score = 100;
    else if (s.name.startsWith(q)) score = 80;
    else if (s.name.includes(q)) score = 60;
    else if (s.englishName.toLowerCase().startsWith(qLower)) score = 50;
    else if (s.englishName.toLowerCase().includes(qLower)) score = 30;
    else if (String(s.number) === q) score = 90;
    return { s, score };
  }).filter((x) => x.score > 0);

  if (revelation) scored = scored.filter((x) => x.s.revelation === revelation);
  if (hasAudio === 'true') scored = scored.filter((x) => (db.chaptersBySurah.get(x.s.number) || []).length > 0);

  scored.sort((a, b) => b.score - a.score);

  const total = scored.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const pageItems = scored.slice(start, start + pageSize).map(({ s }) => {
    const chapters = db.chaptersBySurah.get(s.number) || [];
    return {
      number: s.number,
      name: s.name,
      verses: s.verses,
      revelation: s.revelation,
      hasAudio: chapters.length > 0,
      isSeries: chapters.length > 1,
      coverUrl: `${req.protocol}://${req.get('host')}/media/covers/${s.number}.png`,
    };
  });

  res.json({ query: q, total, page, pageSize, totalPages, hasMore: page < totalPages, items: pageItems });
});

module.exports = router;
