const express = require('express');
const db = require('../db');
const publicTrack = require('../utils/publicTrack');

const router = express.Router();

function coverUrl(req, number) {
  return `${req.protocol}://${req.get('host')}/media/covers/${number}.png`;
}


function surahView(req, surah) {
  const chapters = db.chaptersBySurah.get(surah.number) || [];
  const isSeries = chapters.length > 1;
  return {
    number: surah.number,
    name: surah.name,
    englishName: surah.englishName,
    verses: surah.verses,
    revelation: surah.revelation,
    hasAudio: chapters.length > 0,
    episodesCount: chapters.length,
    isSeries,
    coverUrl: coverUrl(req, surah.number),
  };
}

/**
 * GET /api/surahs
 * پارامترها:
 *   query        جستجوی متنی (نام/معنا/نام انگلیسی/شماره)
 *   revelation   فیلتر مکی|مدنی
 *   hasAudio     "true" فقط سوره‌های دارای صوت
 *   minVerses / maxVerses   بازه تعداد آیات
 *   page, pageSize          صفحه‌بندی (پیش‌فرض page=1, pageSize=20)
 *
 * پاسخ شامل اطلاعات صفحه‌بندی است تا کلاینت بتواند Pagination/Infinite-Scroll پیاده کند.
 */
router.get('/', (req, res) => {
  const { query, revelation, hasAudio, minVerses, maxVerses } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, parseInt(req.query.pageSize, 10) || 20));

  let list = db.SURAHS;

  if (revelation) list = list.filter((s) => s.revelation === revelation);
  if (minVerses) list = list.filter((s) => s.verses >= Number(minVerses));
  if (maxVerses) list = list.filter((s) => s.verses <= Number(maxVerses));
  if (hasAudio === 'true') list = list.filter((s) => (db.chaptersBySurah.get(s.number) || []).length > 0);
  if (hasAudio === 'false') list = list.filter((s) => (db.chaptersBySurah.get(s.number) || []).length === 0);

  if (query) {
    const q = String(query).trim();
    const qLower = q.toLowerCase();
    list = list
      .map((s) => {
        let score = 0;
        if (s.name === q) score = 100;
        else if (s.name.startsWith(q)) score = 80;
        else if (s.name.includes(q)) score = 60;
        else if (s.englishName.toLowerCase().startsWith(qLower)) score = 50;
        else if (s.englishName.toLowerCase().includes(qLower)) score = 30;
        else if (String(s.number) === q) score = 90;
        return { s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.s);
  }

  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;
  const pageItems = list.slice(start, start + pageSize);

  // برای فهرست‌های بدون جستجوی متنی (که ترتیب طبیعی دارند)، کش کوتاه مرورگر مجاز است
  if (!query) res.set('Cache-Control', 'public, max-age=120');

  res.json({
    total,
    page,
    pageSize,
    totalPages,
    hasMore: page < totalPages,
    items: pageItems.map((s) => surahView(req, s)),
  });
});

// GET /api/surahs/:number
router.get('/:number', (req, res) => {
  const number = Number(req.params.number);
  const surah = db.surahsByNumber.get(number);
  if (!surah) return res.status(404).json({ error: 'سوره یافت نشد' });

  const chapters = (db.chaptersBySurah.get(number) || []).map((ch) => {
    const track = db.tracksById.get(ch.trackId);
    return {
      trackId: ch.trackId,
      trackTitle: track ? track.title : null,
      episodeLabel: ch.episodeLabel || null,
      versesRange: ch.versesRange || null,
      startTime: ch.startTime,
      endTime: ch.endTime,
    };
  });

  res.json({ ...surahView(req, surah), chapters });
});

/**
 * GET /api/surahs/:number/play
 * type: "single" -> یک ترک با startTime دقیق (سوره‌های کوچکِ داخل فایل ترکیبی یا سوره تک‌جلسه‌ای)
 * type: "series" -> چند جلسه/قسمت دارد (سوره‌های بزرگ مثل بقره) -> هر جلسه با تعداد آیات و نوعیت سوره
 * type: "none"   -> صوتی ثبت نشده
 */
router.get('/:number/play', (req, res) => {
  const number = Number(req.params.number);
  const surah = db.surahsByNumber.get(number);
  if (!surah) return res.status(404).json({ error: 'سوره یافت نشد' });

  const chapters = db.chaptersBySurah.get(number) || [];
  if (chapters.length === 0) {
    return res.json({ type: 'none', surah: surahView(req, surah) });
  }

  if (chapters.length === 1) {
    const ch = chapters[0];
    const track = db.tracksById.get(ch.trackId);
    return res.json({
      type: 'single',
      surah: surahView(req, surah),
      track: trackWithChapters(track),
      startTime: ch.startTime,
      endTime: ch.endTime,
    });
  }

  const episodes = chapters
    .map((ch) => ({
      track: trackWithChapters(db.tracksById.get(ch.trackId)),
      startTime: ch.startTime,
      endTime: ch.endTime,
      episodeLabel: ch.episodeLabel,
      versesRange: ch.versesRange || null,
    }))
    .sort((a, b) => (a.track?.sessionNumber ?? 0) - (b.track?.sessionNumber ?? 0));

  res.json({
    type: 'series',
    surah: surahView(req, surah),
    episodes,
  });
});

function trackWithChapters(track) {
  if (!track) return null;
  const chaptersInTrack = db.CHAPTERS.filter((c) => c.trackId === track.id).map((c) => {
    const s = db.SURAHS.find((x) => x.number === c.surahNumber);
    return {
      surahNumber: c.surahNumber,
      surahName: s ? s.name : null,
      startTime: c.startTime,
      endTime: c.endTime,
      episodeLabel: c.episodeLabel || null,
    };
  });
  return { ...publicTrack(track), chapters: chaptersInTrack };
}

module.exports = router;
