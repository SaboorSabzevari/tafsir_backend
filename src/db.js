const path = require('path');
const SURAHS = require('./data/surahs');
const { TEACHER } = require('./data/teacher');
const { CONTACTS } = require('./data/contacts');
const { buildCategories } = require('./data/categories');
const { scanMedia } = require('./data/mediaScanner');

const MEDIA_DIR = path.join(__dirname, '..', 'media');

// شیء db یک‌بار ساخته می‌شود و همیشه همان reference به همه‌ی route ها داده می‌شود؛
// initDb() فقط property های آن را پر می‌کند (نه اینکه db را جایگزین کند) تا هر جا
// require('../db') شده همان دیتای نهایی را ببیند.
const db = {
  MEDIA_DIR,
  SURAHS,
  TEACHER,
  CONTACTS,
  TRACKS: [],
  CHAPTERS: [],
  CATEGORIES: [],
  chaptersBySurah: new Map(),
  tracksById: new Map(),
  surahsByNumber: new Map(SURAHS.map((s) => [s.number, s])),
  downloadsStore: new Map(), // deviceId -> Set(trackId)
  ready: false,
};

function getDeviceSet(store, deviceId) {
  if (!store.has(deviceId)) store.set(deviceId, new Set());
  return store.get(deviceId);
}
db.getDeviceSet = getDeviceSet;

/**
 * سرور را با دیتای واقعیِ اسکن‌شده از دیسک (media/surahs/**، media/bundles/**) پر می‌کند.
 * باید پیش از app.listen() یک‌بار await شود (در server.js).
 */
async function initDb() {
  const { tracks, chapters } = await scanMedia({ mediaDir: MEDIA_DIR, surahsByNumber: db.surahsByNumber });

  db.TRACKS = tracks;
  db.CHAPTERS = chapters;
  db.tracksById = new Map(tracks.map((t) => [t.id, t]));

  const chaptersBySurah = new Map();
  for (const ch of chapters) {
    if (!chaptersBySurah.has(ch.surahNumber)) chaptersBySurah.set(ch.surahNumber, []);
    chaptersBySurah.get(ch.surahNumber).push(ch);
  }
  db.chaptersBySurah = chaptersBySurah;

  db.CATEGORIES = buildCategories(SURAHS);

  const withAudio = db.SURAHS.filter((s) => (chaptersBySurah.get(s.number) || []).length > 0).length;
  console.log(`📚 دیتابیس آماده شد: ${db.TRACKS.length} فایل صوتی برای ${withAudio}/${db.SURAHS.length} سوره پیدا شد.`);
  if (withAudio < db.SURAHS.length) {
    console.log(
      `ℹ️  ${db.SURAHS.length - withAudio} سوره هنوز صوت ندارند. برای افزودن، فایل mp3 را در media/surahs/<شماره‌سوره>/ بگذارید (به README مراجعه کنید).`
    );
  }

  db.ready = true;
  return db;
}

module.exports = db;
module.exports.initDb = initDb;
