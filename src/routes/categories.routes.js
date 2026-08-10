const express = require('express');
const db = require('../db');

const router = express.Router();

function coverUrl(req, number) {
  return `${req.protocol}://${req.get('host')}/media/covers/${number}.png`;
}

// GET /api/categories
router.get('/', (req, res) => {
  const items = db.CATEGORIES.map((c) => ({
    id: c.id,
    title: c.title,
    description: c.description,
    surahsCount: c.surahNumbers.length,
  }));
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ count: items.length, items });
});

// GET /api/categories/:id
router.get('/:id', (req, res) => {
  const category = db.CATEGORIES.find((c) => c.id === req.params.id);
  if (!category) return res.status(404).json({ error: 'دسته‌بندی یافت نشد' });

  const surahs = category.surahNumbers
    .map((num) => db.SURAHS.find((s) => s.number === num))
    .filter(Boolean)
    .map((s) => {
      const chapters = db.chaptersBySurah.get(s.number) || [];
      return {
        number: s.number,
        name: s.name,
        verses: s.verses,
        revelation: s.revelation,
        hasAudio: chapters.length > 0,
        isSeries: chapters.length > 1,
        episodesCount: chapters.length,
        coverUrl: coverUrl(req, s.number),
      };
    });

  res.set('Cache-Control', 'public, max-age=300');
  res.json({ id: category.id, title: category.title, description: category.description, surahs });
});

module.exports = router;
