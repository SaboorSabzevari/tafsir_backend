const path = require('path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const fs = require('fs');
const db = require('./src/db');

const app = express();

app.use(cors());
app.use(morgan('dev'));
app.use(express.json());

const coversPath = path.join(__dirname, 'media', 'covers');
console.log('📁 Covers directory:', coversPath);

// ============================================
// ✅ راه‌حل قطعی: یک endpoint خاص برای همه کاورها
// ============================================

// این endpoint باید BEFORE هر چیز دیگری بیاید
app.get('/media/covers/:filename', (req, res) => {
  const filename = req.params.filename;
  const filePath = path.join(coversPath, filename);
  
  console.log(`📁 Requested: ${filename}`);
  console.log(`📁 Full path: ${filePath}`);
  
  // اگر فایل با همین نام وجود دارد
  if (fs.existsSync(filePath)) {
    console.log(`✅ Serving: ${filename}`);
    return res.sendFile(filePath);
  }
  
  // اگر فایل با پسوند درخواستی وجود نداشت، PNG را امتحان کن
  const baseName = path.parse(filename).name;
  const pngPath = path.join(coversPath, `${baseName}.png`);
  
  console.log(`🔍 Trying PNG: ${baseName}.png`);
  console.log(`🔍 PNG exists: ${fs.existsSync(pngPath)}`);
  
  if (fs.existsSync(pngPath)) {
    console.log(`✅ Serving PNG instead: ${baseName}.png`);
    return res.sendFile(pngPath);
  }
  
  // اگر هیچکدام وجود نداشت
  console.log(`❌ File not found: ${filename}`);
  res.status(404).json({ error: 'کاور یافت نشد' });
});

// سرو استاتیک برای سایر فایل‌های media (اختیاری)
app.use('/media', express.static(path.join(__dirname, 'media'), {
  maxAge: '7d',
  immutable: true,
}));

// ============================================
// بقیه کدها
// ============================================

app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'tafsir-quran-backend', 
    dbReady: db.ready, 
    time: new Date().toISOString() 
  });
});

// لیست فایل‌های کاور (برای دیباگ)
app.get('/api/list-covers', (req, res) => {
  try {
    const files = fs.readdirSync(coversPath);
    res.json({
      path: coversPath,
      total: files.length,
      files: files.slice(0, 20)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

async function start() {
  await db.initDb();

  const surahsRoutes = require('./src/routes/surahs.routes');
  const tracksRoutes = require('./src/routes/tracks.routes');
  const categoriesRoutes = require('./src/routes/categories.routes');
  const miscRoutes = require('./src/routes/misc.routes');
  const userRoutes = require('./src/routes/user.routes');

  app.use('/api/surahs', surahsRoutes);
  app.use('/api/tracks', tracksRoutes);
  app.use('/api/categories', categoriesRoutes);
  app.use('/api', miscRoutes);
  app.use('/api', userRoutes);

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({ error: 'مسیر یافت نشد' });
  });

  // Error handler
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'خطای داخلی سرور' });
  });

  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    console.log(`✅ Server running on http://localhost:${PORT}`);
    console.log(`📁 Covers: http://localhost:${PORT}/media/covers/1.png`);
    console.log(`🔄 JPG requests will be served as PNG`);
    console.log(`🔍 Debug: http://localhost:${PORT}/api/list-covers`);
  });
}

start().catch((err) => {
  console.error('❌ راه‌اندازی سرور ناموفق بود:', err);
  process.exit(1);
});

module.exports = app;