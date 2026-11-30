// ───────────────────────────────────────────────
// 上善若水 下單程式（Cloudflare Worker）
// 負責：超商門市地圖、建立訂單、信用卡付款、建立超商寄件單、訂單後台
// 金額一律以 src/data/shop.ts 重新計算，不相信網頁送來的金額。
// ───────────────────────────────────────────────
import {
  priceOrder,
  isClosed,
  validPhone,
  validReceiverName,
  stores,
  type PaymentId,
  type StoreType,
} from '../../src/data/shop.ts';
import { autoPostPage, checkMac, endpoints, newOrderNo, twDate, verifyMac } from './ecpay.ts';

interface Env {
  ORDERS: KVNamespace;
  SITE_URL: string; // 網站網址，例如 https://alex-zhuang0411.github.io/calligraphy
  ECPAY_ENV: 'stage' | 'prod';
  PAY_MERCHANT_ID: string;
  PAY_HASH_KEY: string;
  PAY_HASH_IV: string;
  LOGI_MERCHANT_ID: string;
  LOGI_HASH_KEY: string;
  LOGI_HASH_IV: string;
  SENDER_NAME: string; // 寄件人姓名（中文 2–5 字）
  SENDER_PHONE: string; // 寄件人手機
  ADMIN_PASSWORD: string; // 訂單後台密碼
}

type Status = 'pending_payment' | 'paid' | 'shipping_created' | 'shipping_failed' | 'payment_failed';

interface Order {
  no: string;
  createdAt: string;
  payment: PaymentId;
  items: ReturnType<typeof priceOrder>['lines'];
  subtotal: number;
  shipping: number;
  total: number;
  customer: { name: string; phone: string; email: string; note: string };
  store: { type: StoreType; id: string; name: string; address: string };
  status: Status;
  logistics?: { id?: string; paymentNo?: string; validationNo?: string; status?: string; message?: string };
  tradeNo?: string; // 綠界金流交易編號
  log: string[];
}

const workerUrl = (req: Request) => new URL(req.url).origin;
const siteUrl = (env: Env) => env.SITE_URL.replace(/\/$/, '');

function cors(env: Env, req: Request) {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = new URL(env.SITE_URL).origin;
  const ok = origin === allowed || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const redirect = (to: string) => new Response(null, { status: 303, headers: { Location: to } });

async function formParams(req: Request) {
  const fd = await req.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) out[k] = String(v);
  return out;
}

const getOrder = (env: Env, no: string) => env.ORDERS.get<Order>(`order:${no}`, 'json');
const saveOrder = (env: Env, o: Order) => env.ORDERS.put(`order:${o.no}`, JSON.stringify(o));

// 超商寄件單的商品名稱不能有特殊符號，長度也有限制
const goodsName = (o: Order) => `上善若水春聯${o.items.reduce((s, l) => s + l.qty, 0)}件`;

/** 向綠界建立超商店到店寄件單 */
async function createShipment(env: Env, req: Request, o: Order) {
  const cod = o.payment === 'cod';
  const params: Record<string, string | number> = {
    MerchantID: env.LOGI_MERCHANT_ID,
    MerchantTradeNo: o.no,
    MerchantTradeDate: twDate(),
    LogisticsType: 'CVS',
    LogisticsSubType: o.store.type,
    GoodsAmount: o.total,
    GoodsName: goodsName(o),
    SenderName: env.SENDER_NAME,
    SenderCellPhone: env.SENDER_PHONE,
    ReceiverName: o.customer.name,
    ReceiverCellPhone: o.customer.phone,
    ReceiverStoreID: o.store.id,
    IsCollection: cod ? 'Y' : 'N',
    ServerReplyURL: `${workerUrl(req)}/logistics-notify`,
  };
  if (cod) params.CollectionAmount = o.total;
  if (o.customer.email) params.ReceiverEmail = o.customer.email;
  params.CheckMacValue = checkMac(params, env.LOGI_HASH_KEY, env.LOGI_HASH_IV, 'md5');

  const res = await fetch(endpoints[env.ECPAY_ENV].create, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])),
  });
  const text = await res.text();
  // 成功：1|AllPayLogisticsID=...&CVSPaymentNo=...；失敗：0|錯誤訊息
  const [code, rest = ''] = text.split(/\|(.*)/s);
  if (code === '1') {
    const r = Object.fromEntries(new URLSearchParams(rest));
    o.status = 'shipping_created';
    o.logistics = {
      id: r.AllPayLogisticsID,
      paymentNo: r.CVSPaymentNo,
      validationNo: r.CVSValidationNo,
      status: r.RtnMsg,
    };
    o.log.push(`${twDate()} 寄件單建立 ${r.AllPayLogisticsID}`);
  } else {
    o.status = 'shipping_failed';
    o.logistics = { message: text.slice(0, 300) };
    o.log.push(`${twDate()} 寄件單建立失敗：${text.slice(0, 200)}`);
  }
  await saveOrder(env, o);
  return o;
}

/**
 * 信用卡付款結果
 * 只有綠界伺服器通知（/pay-notify）會建立寄件單；客人瀏覽器回來（/pay-result）只更新狀態，
 * 避免兩邊同時到達時重複建立寄件單。
 */
async function onPaid(env: Env, req: Request, p: Record<string, string>, ship: boolean) {
  const o = await getOrder(env, p.MerchantTradeNo);
  if (!o) return null;
  if (p.RtnCode === '1' && Number(p.TradeAmt) === o.total) {
    if (o.status === 'pending_payment' || o.status === 'payment_failed') {
      o.status = 'paid';
      o.tradeNo = p.TradeNo;
      o.log.push(`${twDate()} 信用卡付款成功 ${p.TradeNo}`);
      await saveOrder(env, o);
    }
    if (ship && o.status === 'paid') return createShipment(env, req, o);
    return o;
  }
  if (o.status !== 'pending_payment') return o;
  o.status = 'payment_failed';
  o.log.push(`${twDate()} 付款未成功：${p.RtnCode} ${p.RtnMsg ?? ''}`);
  await saveOrder(env, o);
  return o;
}

// ── 各個網址 ───────────────────────────────────

/** GET /map?type=UNIMARTC2C&cod=1&mobile=1 → 綠界超商地圖 */
function handleMap(env: Env, req: Request) {
  const q = new URL(req.url).searchParams;
  const type = q.get('type') as StoreType;
  if (!stores.some((s) => s.id === type)) return html('不支援的超商', 400);
  return html(
    autoPostPage(
      endpoints[env.ECPAY_ENV].map,
      {
        MerchantID: env.LOGI_MERCHANT_ID,
        LogisticsType: 'CVS',
        LogisticsSubType: type,
        IsCollection: q.get('cod') === '1' ? 'Y' : 'N',
        ServerReplyURL: `${workerUrl(req)}/map-reply`,
        Device: q.get('mobile') === '1' ? 1 : 0,
      },
      '前往選擇門市…',
    ),
  );
}

/** POST /map-reply ← 綠界把客人選的門市帶回來，再轉回網站 */
async function handleMapReply(env: Env, req: Request) {
  const p = await formParams(req);
  const back = new URLSearchParams({
    stype: p.LogisticsSubType ?? '',
    sid: p.CVSStoreID ?? '',
    sname: p.CVSStoreName ?? '',
    saddr: p.CVSAddress ?? '',
  });
  return redirect(`${siteUrl(env)}/shop/?${back}#checkout`);
}

/** POST /order（JSON）→ 建立訂單 */
async function handleOrder(env: Env, req: Request) {
  if (isClosed()) return json({ ok: false, error: '本季已截止收單' }, 400);
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: '資料格式錯誤' }, 400);
  }
  if (body.website) return json({ ok: false, error: '無法送出' }, 400); // 防機器人欄位

  const priced = priceOrder(Array.isArray(body.items) ? body.items : []);
  const payment = body.payment as PaymentId;
  const store = body.store ?? {};
  const c = body.customer ?? {};
  const name = String(c.name ?? '').trim();
  const phone = String(c.phone ?? '').trim();
  const email = String(c.email ?? '').trim().slice(0, 100);
  const note = String(c.note ?? '').trim().slice(0, 300);

  const errors: string[] = [];
  if (priced.lines.length === 0) errors.push('請選擇商品');
  if (payment !== 'cod' && payment !== 'credit') errors.push('請選擇付款方式');
  if (!stores.some((s) => s.id === store.type) || !store.id) errors.push('請選擇取貨門市');
  if (!validReceiverName(name)) errors.push('收件人姓名需為中文 2–5 字或英文 4–10 字母');
  if (!validPhone(phone)) errors.push('手機格式需為 09 開頭共 10 碼');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Email 格式不正確');
  if (payment === 'cod' && priced.total > 20000) errors.push('取貨付款金額上限為 20,000 元');
  if (errors.length) return json({ ok: false, error: errors.join('、') }, 400);

  const o: Order = {
    no: newOrderNo(),
    createdAt: twDate(),
    payment,
    items: priced.lines,
    subtotal: priced.subtotal,
    shipping: priced.shipping,
    total: priced.total,
    customer: { name, phone, email, note },
    store: {
      type: store.type,
      id: String(store.id).slice(0, 20),
      name: String(store.name ?? '').slice(0, 50),
      address: String(store.address ?? '').slice(0, 120),
    },
    status: payment === 'cod' ? 'paid' : 'pending_payment',
    log: [`${twDate()} 訂單建立`],
  };
  await saveOrder(env, o);

  if (payment === 'cod') {
    await createShipment(env, req, o);
    // 寄件單若建立失敗，訂單仍然成立，你可以在後台按「重新建立寄件單」
    return json({ ok: true, kind: 'cod', orderNo: o.no });
  }

  // 信用卡：把客人帶去綠界付款頁
  const fields: Record<string, string | number> = {
    MerchantID: env.PAY_MERCHANT_ID,
    MerchantTradeNo: o.no,
    MerchantTradeDate: o.createdAt,
    PaymentType: 'aio',
    TotalAmount: o.total,
    TradeDesc: '上善若水春聯',
    ItemName: [
      ...o.items.map((l) => `${l.name} ${l.price}元 x ${l.qty}`),
      ...(o.shipping ? [`運費 ${o.shipping}元 x 1`] : []),
    ].join('#'),
    ReturnURL: `${workerUrl(req)}/pay-notify`,
    OrderResultURL: `${workerUrl(req)}/pay-result`,
    ClientBackURL: `${siteUrl(env)}/shop/`,
    ChoosePayment: 'Credit',
    EncryptType: 1,
  };
  fields.CheckMacValue = checkMac(fields, env.PAY_HASH_KEY, env.PAY_HASH_IV, 'sha256');
  return json({ ok: true, kind: 'credit', orderNo: o.no, action: endpoints[env.ECPAY_ENV].aio, fields });
}

/** POST /pay-notify ← 綠界伺服器通知付款結果 */
async function handlePayNotify(env: Env, req: Request) {
  const p = await formParams(req);
  if (!verifyMac(p, env.PAY_HASH_KEY, env.PAY_HASH_IV, 'sha256')) return new Response('0|CheckMacValue Error');
  await onPaid(env, req, p, true);
  return new Response('1|OK');
}

/** POST /pay-result ← 客人付款完被帶回來 */
async function handlePayResult(env: Env, req: Request) {
  const p = await formParams(req);
  if (!verifyMac(p, env.PAY_HASH_KEY, env.PAY_HASH_IV, 'sha256'))
    return redirect(`${siteUrl(env)}/shop/thanks/?r=fail`);
  const o = await onPaid(env, req, p, false);
  const ok = o && o.status !== 'payment_failed' && o.status !== 'pending_payment';
  return redirect(`${siteUrl(env)}/shop/thanks/?r=${ok ? 'paid' : 'fail'}&o=${p.MerchantTradeNo}`);
}

/** POST /logistics-notify ← 綠界通知物流狀態（已寄出、已到店、已取貨…） */
async function handleLogisticsNotify(env: Env, req: Request) {
  const p = await formParams(req);
  if (!verifyMac(p, env.LOGI_HASH_KEY, env.LOGI_HASH_IV, 'md5')) return new Response('0|CheckMacValue Error');
  const o = await getOrder(env, p.MerchantTradeNo);
  if (o) {
    o.logistics = { ...o.logistics, status: p.RtnMsg };
    o.log.push(`${twDate()} 物流：${p.RtnCode} ${p.RtnMsg}`);
    await saveOrder(env, o);
  }
  return new Response('1|OK');
}

// ── 訂單後台（帳號 admin，密碼 ADMIN_PASSWORD）─────────

function authorized(env: Env, req: Request) {
  const h = req.headers.get('Authorization') ?? '';
  if (!h.startsWith('Basic ') || !env.ADMIN_PASSWORD) return false;
  const [user, pass] = atob(h.slice(6)).split(/:(.*)/s);
  return user === 'admin' && pass === env.ADMIN_PASSWORD;
}

const statusLabel: Record<Status, string> = {
  pending_payment: '等待付款',
  paid: '已付款／待建寄件單',
  shipping_created: '寄件單已建立',
  shipping_failed: '寄件單建立失敗',
  payment_failed: '付款失敗',
};

async function handleAdmin(env: Env, req: Request) {
  if (!authorized(env, req))
    return new Response('需要登入', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="orders", charset="UTF-8"' } });

  if (req.method === 'POST') {
    const p = await formParams(req);
    const o = await getOrder(env, p.no);
    if (o && (o.status === 'shipping_failed' || o.status === 'paid')) await createShipment(env, req, o);
    return redirect(`${workerUrl(req)}/admin`);
  }

  const list = await env.ORDERS.list({ prefix: 'order:' });
  const orders = (await Promise.all(list.keys.map((k) => env.ORDERS.get<Order>(k.name, 'json'))))
    .filter((o): o is Order => !!o)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const esc = (s: unknown) =>
    String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const storeName = (t: string) => stores.find((s) => s.id === t)?.zh ?? t;
  const rows = orders
    .map(
      (o) => `<tr class="${o.status}">
  <td>${esc(o.no)}<br><small>${esc(o.createdAt)}</small></td>
  <td>${o.items.map((l) => `${esc(l.name)} × ${l.qty}`).join('<br>')}</td>
  <td>NT$${o.total}<br><small>${o.payment === 'cod' ? '取貨付款' : '信用卡'}${o.shipping ? `（含運 ${o.shipping}）` : '（免運）'}</small></td>
  <td>${esc(o.customer.name)}<br>${esc(o.customer.phone)}<br><small>${esc(o.customer.email)}</small></td>
  <td>${esc(storeName(o.store.type))} ${esc(o.store.name)}<br><small>${esc(o.store.id)}｜${esc(o.store.address)}</small></td>
  <td>${esc(statusLabel[o.status])}${o.logistics?.paymentNo ? `<br>寄貨編號 <b>${esc(o.logistics.paymentNo)}</b>${o.logistics.validationNo ? ` 驗證碼 <b>${esc(o.logistics.validationNo)}</b>` : ''}` : ''}${o.logistics?.status ? `<br><small>${esc(o.logistics.status)}</small>` : ''}${o.logistics?.message ? `<br><small>${esc(o.logistics.message)}</small>` : ''}
  ${o.status === 'shipping_failed' || o.status === 'paid' ? `<form method="post"><input type="hidden" name="no" value="${esc(o.no)}"><button>重新建立寄件單</button></form>` : ''}</td>
  <td><small>${esc(o.customer.note)}</small></td>
</tr>`,
    )
    .join('');
  return html(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>訂單｜上善若水</title>
<style>body{background:#0b0b0c;color:#ece5d6;font-family:'Noto Serif TC',serif;margin:24px}h1{color:#c8a96a;font-weight:400;letter-spacing:.2em}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid rgba(200,169,106,.22);padding:10px;text-align:left;vertical-align:top}th{color:#c8a96a;font-weight:400}
small{color:#9a9384}b{color:#e4cc96}.shipping_failed td,.payment_failed td{background:rgba(180,60,40,.12)}.pending_payment td{opacity:.55}button{background:#c8a96a;border:0;padding:6px 12px;margin-top:6px;cursor:pointer}</style></head>
<body><h1>訂單 ${orders.length} 筆 ${env.ECPAY_ENV === 'stage' ? '<small>（測試環境）</small>' : ''}</h1>
<table><tr><th>訂單</th><th>商品</th><th>金額</th><th>收件人</th><th>取貨門市</th><th>狀態</th><th>備註</th></tr>${rows}</table></body></html>`);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    const h = cors(env, req);
    try {
      if (req.method === 'OPTIONS') return new Response(null, { headers: h });
      if (pathname === '/map' && req.method === 'GET') return handleMap(env, req);
      if (pathname === '/map-reply' && req.method === 'POST') return await handleMapReply(env, req);
      if (pathname === '/order' && req.method === 'POST') {
        const r = await handleOrder(env, req);
        for (const [k, v] of Object.entries(h)) r.headers.set(k, v);
        return r;
      }
      if (pathname === '/pay-notify' && req.method === 'POST') return await handlePayNotify(env, req);
      if (pathname === '/pay-result' && req.method === 'POST') return await handlePayResult(env, req);
      if (pathname === '/logistics-notify' && req.method === 'POST') return await handleLogisticsNotify(env, req);
      if (pathname === '/admin') return await handleAdmin(env, req);
      if (pathname === '/') return new Response('上善若水 下單服務運作中');
      return new Response('Not found', { status: 404 });
    } catch (e) {
      console.error(e);
      return json({ ok: false, error: '系統忙碌，請稍後再試或私訊我們' }, 500, h);
    }
  },
};
