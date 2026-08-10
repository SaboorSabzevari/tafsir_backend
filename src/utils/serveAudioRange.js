const fs = require('fs');

/**
 * سرو فایل صوتی با پشتیبانی کامل از Range Request (RFC 7233).
 * این تابع پایه‌ی مشترک هم برای استریم پخش و هم برای دانلود قابل‌ازسرگیری
 * (دقیقاً مشابه تلگرام: کلاینت با فرستادن هدر Range از همان بایتِ قطع‌شده ادامه می‌دهد).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {string} filePath مسیر فایل روی دیسک
 * @param {{ attachmentName?: string, mimeType?: string }} [opts] اگر attachmentName ست شود، هدر Content-Disposition برای دانلود اضافه می‌شود
 */
function serveAudioRange(req, res, filePath, opts = {}) {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'فایل صوتی روی سرور موجود نیست' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  const baseHeaders = {
    'Content-Type': opts.mimeType || 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    // محتوای صوتی حجیم/دستگاه‌محور است؛ کش HTTP لازم نیست، کش واقعی سمت کلاینت (فایل دانلودشده) انجام می‌شود
    'Cache-Control': 'no-store',
  };
  if (opts.attachmentName) {
    baseHeaders['Content-Disposition'] = `attachment; filename="${encodeURIComponent(opts.attachmentName)}"`;
  }

  if (!range) {
    res.writeHead(200, { ...baseHeaders, 'Content-Length': fileSize });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const match = /bytes=(\d*)-(\d*)/.exec(range);
  let start = match && match[1] ? parseInt(match[1], 10) : 0;
  let end = match && match[2] ? parseInt(match[2], 10) : fileSize - 1;
  if (Number.isNaN(start) || start < 0) start = 0;
  if (Number.isNaN(end) || end >= fileSize) end = fileSize - 1;

  if (start > end || start >= fileSize) {
    res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
    res.end();
    return;
  }

  const chunkSize = end - start + 1;
  res.writeHead(206, {
    ...baseHeaders,
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Content-Length': chunkSize,
  });
  fs.createReadStream(filePath, { start, end }).pipe(res);
}

module.exports = serveAudioRange;
