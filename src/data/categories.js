/**
 * دسته‌بندی‌های موضوعی. برای دسته‌های «مکی»/«مدنی»/«بلند» لیست سوره‌ها به‌صورت خودکار
 * از روی surahs.js محاسبه می‌شود (نیازی به ویرایش نیست). برای بقیه دسته‌ها، اگر خواستید
 * دسته‌بندی متفاوتی داشته باشید کافیست آرایه‌ی surahNumbers را ویرایش کنید.
 *
 * @param {Array} SURAHS
 * @returns {Array<{id:string, title:string, description:string, surahNumbers:number[]}>}
 */
function buildCategories(SURAHS) {
  const juzAmmaNumbers = [];
  for (let n = 78; n <= 114; n++) juzAmmaNumbers.push(n);

  return [
    {
      id: 'meccan',
      title: 'سوره‌های مکی',
      description: 'سوره‌هایی که پیش از هجرت پیامبر (ص) به مدینه نازل شده‌اند.',
      surahNumbers: SURAHS.filter((s) => s.revelation === 'مکی').map((s) => s.number),
    },
    {
      id: 'medinan',
      title: 'سوره‌های مدنی',
      description: 'سوره‌هایی که پس از هجرت پیامبر (ص) به مدینه نازل شده‌اند.',
      surahNumbers: SURAHS.filter((s) => s.revelation === 'مدنی').map((s) => s.number),
    },
    {
      id: 'long',
      title: 'سوره‌های بلند',
      description: 'سوره‌های دارای بیش از ۱۰۰ آیه.',
      surahNumbers: SURAHS.filter((s) => s.verses >= 100).map((s) => s.number),
    },
    {
      id: 'juz-amma',
      title: 'جزء عمّ (سوره‌های کوتاه)',
      description: 'سوره‌های کوتاه پایانی قرآن کریم (از سوره النبأ تا الناس).',
      surahNumbers: juzAmmaNumbers,
    },
    {
      id: 'baqarah-series',
      title: 'تفسیر سوره بقره (سری کامل)',
      description: 'مجموعه‌ی چندجلسه‌ای تفسیر سوره بقره.',
      surahNumbers: [2],
    },
    {
      id: 'prophets-stories',
      title: 'داستان‌های پیامبران',
      description: 'سوره‌هایی که بخش قابل‌توجهی از آن‌ها به سرگذشت پیامبران الهی می‌پردازد.',
      surahNumbers: [7, 10, 11, 12, 18, 19, 20, 21, 26, 27, 28, 37],
    },
    {
      id: 'creed-monotheism',
      title: 'توحید و عقاید',
      description: 'سوره‌هایی با محوریت توحید، معاد و مبانی اعتقادی.',
      surahNumbers: [1, 36, 55, 56, 67, 78, 81, 82, 84, 99, 112],
    },
    {
      id: 'rulings-worship',
      title: 'احکام و عبادات',
      description: 'سوره‌هایی که بخش عمده‌ای از آیات فقهی و احکام عملی در آن‌ها آمده است.',
      surahNumbers: [2, 4, 5, 9, 24, 33, 65],
    },
  ];
}

module.exports = { buildCategories };
