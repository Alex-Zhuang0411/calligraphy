// ───────────────────────────────────────────────
// 網站基本設定：名稱、聯絡方式都在這裡改
// ───────────────────────────────────────────────

export const site = {
  // 網站名稱（暫定，之後換成你的字號或工作室名稱）
  name: { zh: '莊 · 書法', en: 'Zhuang Calligraphy' },

  // 首頁大標語
  tagline: {
    zh: '一筆一畫，為重要的日子留下墨跡',
    en: 'Every stroke, written for the days that matter',
  },

  // 商業 LINE 連結（拿到後貼上，例如 'https://lin.ee/xxxxxxx'）
  // 留空時，所有「LINE 諮詢」按鈕會先改連到 IG 私訊
  line: '',

  instagram: {
    handle: 'amtb.zxzhuang',
    url: 'https://www.instagram.com/amtb.zxzhuang/',
    dm: 'https://ig.me/m/amtb.zxzhuang',
  },
};

/** 委託／詢價按鈕要去的網址：有 LINE 用 LINE，沒有先用 IG 私訊 */
export const contactUrl = site.line || site.instagram.dm;
export const contactLabel = site.line
  ? { zh: 'LINE 諮詢', en: 'Inquire on LINE' }
  : { zh: '私訊諮詢', en: 'Send a Message' };

/** 作品分類（作品檔案裡的 category 要用這裡的 key） */
export const categories = {
  chunlian: { zh: '春聯', en: 'Spring Couplets' },
  heartsutra: { zh: '心經框', en: 'Heart Sutra Frames' },
  custom: { zh: '客製作品', en: 'Custom Works' },
} as const;

export type CategoryKey = keyof typeof categories;

/** 把站內路徑加上 base（/calligraphy），避免部署到 GitHub Pages 後連結壞掉 */
export function url(path = '/') {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}`;
}
