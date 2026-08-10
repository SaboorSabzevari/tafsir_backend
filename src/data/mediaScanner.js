const fs = require('fs');
const path = require('path');
const mm = require('music-metadata');

/**
 * اسکنر رسانه — قلب سیستم «فقط دیتای واقعی بگذار».
 *
 * این ماژول در زمان بالا آمدن سرور، پوشه‌های زیر را می‌خواند و از روی خودِ فایل‌های
 * صوتی واقعی (نه دیتای فیک/تخمینی) TRACKS و CHAPTERS را می‌سازد:
 *
 *   media/surahs/<شماره‌سوره>/*.mp3      هر فایل = یک جلسه/قسمت مستقل از همان سوره
 *       + (اختیاری) meta.json             برای override عنوان/توضیح/بازه‌آیات/یوتیوب/تاریخ
 *
 *   media/bundles/*.mp3                  چند سوره کوتاه پشت‌سرهم در یک فایل
 *   media/bundles/bundles.json           فقط ثانیه‌ی شروعِ هر سوره داخل فایل (پایان خودکار محاسبه می‌شود)
 *
 * مدت‌زمان (duration) و حجم فایل (fileSize) هرگز تخمینی نیستند — همیشه مستقیماً از
 * خودِ فایل صوتی خوانده می‌شوند (music-metadata برای duration واقعی، fs.stat برای حجم واقعی).
 */

const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.wav', '.ogg', '.aac'];
const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
};

function mimeTypeFor(filePath) {
  return MIME_BY_EXT[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

function pad(n) {
  return n.toString().padStart(2, '0');
}
function formatDurationLabel(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${pad(m)}:${pad(sec)}`;
}
function formatFileSizeLabel(bytes) {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}
function formatDateFromStat(stat) {
  const d = stat.birthtime && stat.birthtime.getTime() > 0 ? stat.birthtime : stat.mtime;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

/** مرتب‌سازی طبیعی نام فایل‌ها: "2.mp3" باید قبل از "10.mp3" بیاید */
function naturalCompare(a, b) {
  const re = /(\d+)|(\D+)/g;
  const aParts = a.match(re) || [];
  const bParts = b.match(re) || [];
  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const ap = aParts[i] ?? '';
    const bp = bParts[i] ?? '';
    const an = Number(ap);
    const bn = Number(bp);
    if (!Number.isNaN(an) && !Number.isNaN(bn) && ap !== '' && bp !== '') {
      if (an !== bn) return an - bn;
    } else if (ap !== bp) {
      return ap < bp ? -1 : 1;
    }
  }
  return 0;
}

function listAudioFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => {
      if (!AUDIO_EXTENSIONS.includes(path.extname(e.name).toLowerCase())) return false;
      // با fs.statSync (نه lstat) دنبال symlink هم می‌رویم؛ چون پوشه‌های دمو از symlink
      // برای اشتراک‌گذاری فایل‌های نمونه استفاده می‌کنند و در production هم بی‌ضرر است.
      try {
        return fs.statSync(path.join(dir, e.name)).isFile();
      } catch {
        return false;
      }
    })
    .map((e) => e.name)
    .sort(naturalCompare);
}

async function probe(filePath) {
  const stat = fs.statSync(filePath);
  let durationSeconds = 0;
  try {
    const meta = await mm.parseFile(filePath, { duration: true });
    // ثانیه صحیح: هم برای سازگاری JSON با مدل‌های سمت کلاینت (که int می‌خوانند) و هم چون
    // دقت زیر ثانیه برای UI/seek کاربردی ندارد.
    durationSeconds = Math.round(meta.format.duration || 0);
  } catch (e) {
    console.warn(`⚠️  خواندن مدت‌زمان فایل ناموفق بود (${filePath}): ${e.message}`);
  }
  return { stat, durationSeconds };
}

/** تقسیم متوازن آیات یک سوره بین N جلسه (وقتی meta.json برای یک جلسه versesRange نداده باشد) */
function evenVerseSplit(totalVerses, sessionsTotal) {
  const base = Math.floor(totalVerses / sessionsTotal);
  const remainder = totalVerses % sessionsTotal;
  const ranges = [];
  let cursor = 1;
  for (let i = 0; i < sessionsTotal; i++) {
    const count = base + (i < remainder ? 1 : 0);
    const from = cursor;
    const to = cursor + count - 1;
    cursor = to + 1;
    ranges.push({ from, to, count });
  }
  return ranges;
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (e) {
    console.warn(`⚠️  فایل JSON نامعتبر است و نادیده گرفته شد (${filePath}): ${e.message}`);
    return null;
  }
}

/**
 * اسکن media/surahs/<number>/ برای همه‌ی ۱۱۴ سوره.
 * هر پوشه‌ای که فایل صوتی نداشته باشد، یعنی هنوز صوتی برای آن سوره ثبت نشده (hasAudio=false).
 */
async function scanSurahFolders({ surahsDir, surahsByNumber }) {
  const tracks = [];
  const chapters = [];

  for (const surah of surahsByNumber.values()) {
    const dir = path.join(surahsDir, String(surah.number));
    const files = listAudioFiles(dir);
    if (files.length === 0) continue; // بدون صوت -> سوره در حالت "none" باقی می‌ماند

    const meta = readJsonIfExists(path.join(dir, 'meta.json'));
    const episodeOverridesByFile = new Map();
    if (meta) {
      if (Array.isArray(meta.episodes)) {
        for (const ep of meta.episodes) {
          if (ep && ep.file) episodeOverridesByFile.set(ep.file, ep);
        }
      } else if (files.length === 1) {
        // برای پوشه‌ی تک‌فایلی، meta.json می‌تواند مستقیماً override باشد (بدون آرایه‌ی episodes)
        episodeOverridesByFile.set(files[0], meta);
      }
    }

    const sessionsTotal = files.length;
    const autoVerseRanges = sessionsTotal > 1 ? evenVerseSplit(surah.verses, sessionsTotal) : null;

    for (let idx = 0; idx < files.length; idx++) {
      const fileName = files[idx];
      const filePath = path.join(dir, fileName);
      const override = episodeOverridesByFile.get(fileName) || {};
      const { stat, durationSeconds } = await probe(filePath);

      const versesRange =
        override.versesRange && sessionsTotal > 1
          ? { from: override.versesRange.from, to: override.versesRange.to, count: override.versesRange.to - override.versesRange.from + 1 }
          : autoVerseRanges
          ? autoVerseRanges[idx]
          : null;

      // شناسه‌ی پایدار بر اساس شماره‌سوره + ترتیب فایل (نه شمارنده‌ی سراسری) —
      // یعنی افزودن/حذف صوت در یک سوره، شناسه‌های سوره‌های دیگر را جابه‌جا نمی‌کند
      // و کش سمت اپ (دانلودها و...) با ری‌استارت سرور خراب نمی‌شود.
      const id = `s${surah.number}-${idx + 1}`;
      const title =
        override.title || (sessionsTotal > 1 ? `تفسیر سوره ${surah.name} - جلسه ${idx + 1}` : `تفسیر سوره ${surah.name}`);
      const description =
        override.description ||
        (versesRange
          ? `در این جلسه آیات ${versesRange.from} تا ${versesRange.to} سوره ${surah.name} (${versesRange.count} آیه) بررسی و تفسیر می‌شود.`
          : `تفسیر سوره ${surah.name} (${surah.meaning}) - ${surah.verses} آیه - نزول ${surah.revelation}.`);

      tracks.push({
        id,
        seriesTitle: `تفسیر سوره ${surah.name}`,
        sessionNumber: idx + 1,
        sessionsTotal,
        title,
        description,
        durationSeconds,
        durationLabel: formatDurationLabel(durationSeconds),
        publishDate: override.publishDate || formatDateFromStat(stat),
        fileSizeLabel: formatFileSizeLabel(stat.size),
        fileSizeBytes: stat.size,
        versesRange,
        revelation: surah.revelation,
        audioFilePath: filePath,
        audioMimeType: mimeTypeFor(filePath),
        youtubeVideoId: override.youtubeVideoId || null,
        category: 'series',
        bundledSurahs: [],
      });

      chapters.push({
        surahNumber: surah.number,
        trackId: id,
        startTime: 0,
        endTime: Math.round(durationSeconds),
        episodeLabel: sessionsTotal > 1 ? `جلسه ${idx + 1}` : null,
        versesRange,
      });
    }
  }

  return { tracks, chapters };
}

/**
 * اسکن media/bundles/ — فایل‌هایی که چند سوره‌ی کوتاه پشت‌سرهم دارند.
 * زمان شروع هر سوره از bundles.json خوانده می‌شود؛ زمان پایان به‌صورت خودکار
 * (شروع سوره‌ی بعدی، یا برای آخرین سوره: پایان واقعی فایل) محاسبه می‌شود.
 */
async function scanBundles({ bundlesDir, surahsByNumber, alreadyCoveredSurahs }) {
  const tracks = [];
  const chapters = [];

  const manifestPath = path.join(bundlesDir, 'bundles.json');
  const manifest = readJsonIfExists(manifestPath);
  if (!manifest || !Array.isArray(manifest)) return { tracks, chapters };

  for (const entry of manifest) {
    if (!entry || !entry.file || !Array.isArray(entry.surahs) || entry.surahs.length === 0) continue;
    const filePath = path.join(bundlesDir, entry.file);
    if (!fs.existsSync(filePath)) {
      console.warn(`⚠️  فایل bundle در bundles.json ذکر شده اما روی دیسک نیست: ${entry.file}`);
      continue;
    }

    const { stat, durationSeconds } = await probe(filePath);
    const sortedSurahs = [...entry.surahs].sort((a, b) => a.startTime - b.startTime);

    const validEntries = [];
    for (const s of sortedSurahs) {
      const surah = surahsByNumber.get(s.number);
      if (!surah) {
        console.warn(`⚠️  شماره سوره نامعتبر در ${entry.file}: ${s.number}`);
        continue;
      }
      if (alreadyCoveredSurahs.has(s.number)) {
        console.warn(`⚠️  سوره ${s.number} هم در media/surahs و هم در bundle «${entry.file}» تعریف شده؛ نسخه‌ی پوشه‌ی مستقل اولویت دارد و این مورد از bundle نادیده گرفته شد.`);
        continue;
      }
      validEntries.push({ ...s, surah });
    }
    if (validEntries.length === 0) continue;

    // شناسه‌ی پایدار بر اساس نام فایل bundle (نه شمارنده‌ی سراسری) — تغییر در جای دیگر media/ این را جابه‌جا نمی‌کند
    const id = `b-${path.basename(entry.file, path.extname(entry.file))}`;
    const chapterEntries = validEntries.map((s, i) => {
      const endTime = i < validEntries.length - 1 ? validEntries[i + 1].startTime : Math.round(durationSeconds);
      alreadyCoveredSurahs.add(s.number);
      return {
        surahNumber: s.number,
        trackId: id,
        startTime: s.startTime,
        endTime,
        episodeLabel: null,
        versesRange: null,
      };
    });

    const firstName = validEntries[0].surah.name;
    const lastName = validEntries[validEntries.length - 1].surah.name;
    const bundledSurahs = validEntries.map((s) => s.number);

    tracks.push({
      id,
      seriesTitle: entry.title || `مجموعه تفسیر سوره‌های ${firstName} تا ${lastName}`,
      sessionNumber: 1,
      sessionsTotal: 1,
      title: entry.title || `تفسیر سوره‌های ${firstName} تا ${lastName}`,
      description:
        entry.description ||
        `این فایل شامل تفسیر ${validEntries.length} سوره کوتاه پشت‌سرهم است (${validEntries.map((s) => s.surah.name).join('، ')}). با انتخاب هر سوره از لیست، پخش دقیقاً از ابتدای همان سوره آغاز می‌شود.`,
      durationSeconds,
      durationLabel: formatDurationLabel(durationSeconds),
      publishDate: entry.publishDate || formatDateFromStat(stat),
      fileSizeLabel: formatFileSizeLabel(stat.size),
      fileSizeBytes: stat.size,
      versesRange: null,
      revelation: null,
      audioFilePath: filePath,
      audioMimeType: mimeTypeFor(filePath),
      youtubeVideoId: entry.youtubeVideoId || null,
      category: 'bundle',
      bundledSurahs,
    });

    chapters.push(...chapterEntries);
  }

  return { tracks, chapters };
}

/**
 * @param {{ mediaDir: string, surahsByNumber: Map<number, object> }} opts
 * @returns {Promise<{ tracks: any[], chapters: any[] }>}
 */
async function scanMedia({ mediaDir, surahsByNumber }) {
  const surahsDir = path.join(mediaDir, 'surahs');
  const bundlesDir = path.join(mediaDir, 'bundles');

  const fromSurahFolders = await scanSurahFolders({ surahsDir, surahsByNumber });

  const alreadyCoveredSurahs = new Set(fromSurahFolders.chapters.map((c) => c.surahNumber));
  const fromBundles = await scanBundles({ bundlesDir, surahsByNumber, alreadyCoveredSurahs });

  return {
    tracks: [...fromSurahFolders.tracks, ...fromBundles.tracks],
    chapters: [...fromSurahFolders.chapters, ...fromBundles.chapters],
  };
}

module.exports = { scanMedia, naturalCompare, formatDurationLabel, formatFileSizeLabel };