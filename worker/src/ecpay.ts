// 綠界 ECPay 共用工具：CheckMacValue、網址、日期格式
import { createHash } from 'node:crypto';

export const endpoints = {
  stage: {
    aio: 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5',
    map: 'https://logistics-stage.ecpay.com.tw/Express/map',
    create: 'https://logistics-stage.ecpay.com.tw/Express/Create',
  },
  prod: {
    aio: 'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5',
    map: 'https://logistics.ecpay.com.tw/Express/map',
    create: 'https://logistics.ecpay.com.tw/Express/Create',
  },
} as const;

/** 綠界規定的網址編碼（等同 .NET HttpUtility.UrlEncode 後轉小寫） */
function ecpayEncode(s: string) {
  return encodeURIComponent(s)
    .replace(/%20/g, '+')
    .replace(/~/g, '%7e')
    .replace(/'/g, '%27')
    .toLowerCase();
}

/**
 * 計算 CheckMacValue
 * 金流用 sha256，物流用 md5
 */
export function checkMac(
  params: Record<string, string | number>,
  hashKey: string,
  hashIV: string,
  algo: 'sha256' | 'md5',
) {
  const keys = Object.keys(params)
    .filter((k) => k !== 'CheckMacValue')
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0));
  const raw = `HashKey=${hashKey}&${keys.map((k) => `${k}=${params[k]}`).join('&')}&HashIV=${hashIV}`;
  return createHash(algo).update(ecpayEncode(raw)).digest('hex').toUpperCase();
}

export function verifyMac(params: Record<string, string>, hashKey: string, hashIV: string, algo: 'sha256' | 'md5') {
  const got = (params.CheckMacValue ?? '').toUpperCase();
  return got.length > 0 && got === checkMac(params, hashKey, hashIV, algo);
}

/** 台灣時間 yyyy/MM/dd HH:mm:ss */
export function twDate(d = new Date()) {
  const t = new Date(d.getTime() + 8 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}/${p(t.getUTCMonth() + 1)}/${p(t.getUTCDate())} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}`;
}

/** 訂單編號：SS + yyMMddHHmmss + 4 碼亂數（共 18 碼，綠界上限 20） */
export function newOrderNo(d = new Date()) {
  const s = twDate(d).replace(/\D/g, '').slice(2);
  const r = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0');
  return `SS${s}${r}`;
}

/** 產生一個會自動送出的表單頁（把客人帶到綠界頁面用） */
export function autoPostPage(action: string, fields: Record<string, string | number>, title = '前往綠界…') {
  const esc = (v: string | number) =>
    String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inputs = Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join('');
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{background:#0b0b0c;color:#c8a96a;font-family:serif;display:grid;place-items:center;min-height:100vh;margin:0;letter-spacing:.2em}</style></head>
<body><form id="f" method="post" action="${esc(action)}">${inputs}<noscript><button>繼續</button></noscript></form><p>${esc(title)}</p>
<script>document.getElementById('f').submit()</script></body></html>`;
}
