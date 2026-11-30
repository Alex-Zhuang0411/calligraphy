// ───────────────────────────────────────────────
// 線上選購設定：商品、價格、運費都在這裡改
// 網站和下單程式（worker/）共用這一份，價格以這裡為準，
// 客人在網頁上改不了金額。
// ───────────────────────────────────────────────

export const shop = {
  // 網站上要不要顯示「選購」頁與導覽列入口
  enabled: true,

  // 下單程式（Cloudflare Worker）的網址，部署後貼上，例如
  // 'https://calligraphy-shop.xxxx.workers.dev'
  // 留空時，選購頁只能看、不能送出訂單（本機開發會自動連 http://localhost:8787）
  api: '',

  // 這一季的標題
  season: { zh: '丁未羊年 · 春聯預購', en: 'Year of the Goat · Spring Couplets' },

  // 運費：未滿門檻收 shippingFee，滿門檻免運
  shippingFee: 65,
  freeShippingThreshold: 600,

  // 收單截止日（台灣時間，這天 23:59 後不能下單）
  orderDeadline: '2027-01-20',

  // 單一品項最多買幾份
  maxQtyPerItem: 10,

  // 客人個資（姓名、手機、Email、備註）在訂單建立後保留幾天，之後自動去識別化
  piiRetentionDays: 90,

  // Cloudflare Turnstile 機器人驗證的「網站金鑰」（公開的那組），留空就不啟用
  turnstileSiteKey: '',
};

/** 取貨超商（綠界 C2C 店到店） */
export const stores = [
  { id: 'UNIMARTC2C', zh: '7-ELEVEN', en: '7-Eleven' },
  { id: 'FAMIC2C', zh: '全家', en: 'FamilyMart' },
  { id: 'HILIFEC2C', zh: '萊爾富', en: 'Hi-Life' },
] as const;
export type StoreType = (typeof stores)[number]['id'];

/** 付款方式 */
export const payments = [
  { id: 'cod', zh: '超商取貨付款', en: 'Pay at Store on Pickup' },
  { id: 'credit', zh: '信用卡線上付款', en: 'Credit Card' },
] as const;
export type PaymentId = (typeof payments)[number]['id'];

export interface Product {
  id: string; // 英數字，不要重複
  name: { zh: string; en: string };
  price: number; // 新台幣
  contents: string[]; // 一組裡有什麼
  size?: string;
  desc?: { zh: string; en: string };
  image: string; // src/assets/works/ 裡的檔名（不含 .jpg）
  soldOut?: boolean; // 賣完改 true
}

// TODO：以下三款是示意，請換成實際的羊年標準款內容與價格
export const products: Product[] = [
  {
    id: 'doufang-pair',
    name: { zh: '斗方二入', en: 'Square Duo' },
    price: 200,
    contents: ['「春」斗方', '「福」斗方'],
    size: '約 26 × 26 cm',
    desc: { zh: '貼在門上、櫃上都合適的小斗方。', en: 'Small squares for doors and cabinets.' },
    image: 'chunlian-2024-doufang-set',
  },
  {
    id: 'couplet',
    name: { zh: '對聯＋橫批', en: 'Couplet & Banner' },
    price: 400,
    contents: ['上聯', '下聯', '橫批'],
    size: '對聯約 18 × 90 cm',
    desc: { zh: '大門用的標準對聯一組。', en: 'A standard couplet set for the front door.' },
    image: 'chunlian-2024-couplet-set',
  },
  {
    id: 'full-set',
    name: { zh: '新春全套組', en: 'Full New Year Set' },
    price: 600,
    contents: ['上聯', '下聯', '橫批', '「春」斗方', '「福」斗方'],
    size: '對聯約 18 × 90 cm',
    desc: { zh: '對聯、橫批加兩張斗方，一次備齊。', en: 'Everything for the door in one set.' },
    image: 'chunlian-2024-longnian-package',
  },
];

/** 算運費與總金額（網頁和下單程式都用這個，確保金額一致） */
export function priceOrder(items: { id: string; qty: number }[]) {
  const lines = [];
  for (const it of items) {
    const p = products.find((x) => x.id === it.id);
    const qty = Math.floor(Number(it.qty));
    if (!p || p.soldOut || !(qty > 0)) continue;
    const q = Math.min(qty, shop.maxQtyPerItem);
    lines.push({ id: p.id, name: p.name.zh, price: p.price, qty: q, amount: p.price * q });
  }
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const shipping = subtotal === 0 || subtotal >= shop.freeShippingThreshold ? 0 : shop.shippingFee;
  return { lines, subtotal, shipping, total: subtotal + shipping };
}

/** 收單截止了沒（以台灣時間 UTC+8 計） */
export function isClosed(now = new Date()) {
  const end = new Date(`${shop.orderDeadline}T23:59:59+08:00`);
  return now > end;
}

/** 超商寄件規定：收件人姓名中文 2–5 字，或英文 4–10 字母（不可有數字、符號） */
export function validReceiverName(name: string) {
  const n = name.trim();
  return /^[一-鿿]{2,5}$/.test(n) || /^[A-Za-z]{4,10}$/.test(n);
}
export function validPhone(phone: string) {
  return /^09\d{8}$/.test(phone.trim());
}
