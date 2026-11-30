# 下單程式（Cloudflare Worker）

網站本身放在 GitHub Pages，是純靜態的。綠界需要用密鑰簽名，密鑰不能放在網頁裡，
所以另外用一支小程式放在 Cloudflare Workers（免費額度就夠用）處理：

| 網址 | 做什麼 |
|---|---|
| `GET /map` | 把客人帶到綠界超商門市地圖 |
| `POST /map-reply` | 綠界把選好的門市送回來，再轉回選購頁 |
| `POST /order` | 建立訂單。取貨付款→直接建立超商寄件單；信用卡→回傳綠界付款頁資料 |
| `POST /pay-notify` | 綠界通知信用卡付款結果 → 建立寄件單 |
| `POST /pay-result` | 客人付款完回來 → 轉到感謝頁 |
| `POST /logistics-notify` | 綠界通知物流狀態（已到店、已取貨…） |
| `GET /admin` | 訂單後台（帳號 `admin`，密碼是 `ADMIN_PASSWORD`） |

價格、運費、免運門檻都在 `src/data/shop.ts`，網站和這支程式共用，客人改不了金額。

## 上線步驟（只需要做一次）

### 1. 綠界
1. 到 [綠界](https://www.ecpay.com.tw/) 註冊**個人會員**，完成身分驗證並綁定收款帳戶。
2. 申請開通：**物流 → 超商取貨 C2C（店到店）**、**金流 → 信用卡**。
3. 審核通過後，在廠商後台「系統開發管理 → 系統介接設定」找到 **MerchantID、HashKey、HashIV**。

### 2. Cloudflare
1. 註冊 [Cloudflare](https://dash.cloudflare.com/sign-up)（免費）。
2. **Storage & Databases → KV → Create**，名稱填 `ORDERS`，把產生的 **ID** 貼到 `worker/wrangler.toml` 的 `id = "..."`。
3. **My Profile → API Tokens → Create Token**，選「Edit Cloudflare Workers」範本，產生 token。
4. 記下右側欄的 **Account ID**。
5. **Turnstile → Add widget**（機器人驗證，免費）：網域填 `alex-zhuang0411.github.io`，模式選 **Managed**。
   產生後會有兩組金鑰：**網站金鑰（Site Key）** 貼到 `src/data/shop.ts` 的 `turnstileSiteKey`；**密鑰（Secret Key）** 放到下一步的 GitHub Secret。

### 3. GitHub（repo → Settings → Secrets and variables → Actions → New repository secret）

| Secret 名稱 | 填什麼 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | 步驟 2-3 的 token |
| `CLOUDFLARE_ACCOUNT_ID` | 步驟 2-4 的 Account ID |
| `PAY_MERCHANT_ID` / `PAY_HASH_KEY` / `PAY_HASH_IV` | 綠界金流的三組值 |
| `LOGI_MERCHANT_ID` / `LOGI_HASH_KEY` / `LOGI_HASH_IV` | 綠界物流的三組值（正式帳號通常和金流相同） |
| `SENDER_NAME` | 寄件人姓名（中文 2–5 字，要和證件相同） |
| `SENDER_PHONE` | 寄件人手機 |
| `ADMIN_PASSWORD` | 訂單後台密碼，**至少 12 個字元**（太短後台會直接停用） |
| `TURNSTILE_SECRET` | 步驟 2-5 的 Turnstile **密鑰（Secret Key）** |

這些都存在 GitHub 的加密 Secrets 裡，**不會出現在公開的程式碼中**。

### 4. 部署
1. 到 repo 的 **Actions → Deploy shop worker → Run workflow**。
2. 完成後，Cloudflare 會給一個網址，例如 `https://calligraphy-shop.xxxx.workers.dev`。
3. 把它貼到 `src/data/shop.ts` 的 `api: ''`，網站重新部署後就能下單了。

### 5. 先用測試環境試一次，再切正式
`wrangler.toml` 的 `ECPAY_ENV = "stage"` 是綠界測試環境（不會真的扣款、寄件）。
自己下一張單確認沒問題後，改成 `"prod"` 並把 Secrets 換成正式帳號的值。

## 資安防護

| 項目 | 做法 |
|---|---|
| 信用卡資料 | 只在綠界頁面輸入，本站與這支程式都拿不到 |
| 綠界金鑰 | 只存在 GitHub Secrets / Cloudflare 加密變數，不在程式碼裡 |
| 金額竄改 | 金額一律由程式依 `shop.ts` 重算，再自己簽章 |
| 付款通知偽造 | 每筆綠界通知都驗證 CheckMacValue 與金額 |
| 假訂單、洗單 | Turnstile 機器人驗證；每個 IP 每分鐘最多 5 次、每天最多 20 次 |
| 後台被猜密碼 | 密碼至少 12 字元；同一 IP 錯 5 次鎖 15 分鐘；不快取、不能被嵌入、不被搜尋引擎收錄 |
| 後台被跨站操作 | 後台按鈕只接受從後台頁面本身送出（檢查 Origin） |
| 個資保存 | 每天 03:00 自動檢查：訂單成立 90 天後（未付款訂單 7 天後）姓名、手機只留部分，Email 與備註刪除；訂單編號與金額保留供對帳。天數在 `shop.ts` 的 `piiRetentionDays` |
| 個資告知 | 結帳表單旁有告知文字，並連到 `/privacy` 隱私權政策 |

## 出貨
1. 打開 `https://你的worker網址/admin`，看到新訂單和**寄貨編號**。
2. 到 7-11 用 ibon、全家用 FamiPort、萊爾富用 Life-ET 輸入寄貨編號，列印寄件單後交給店員。
3. 寄件單建立失敗的訂單會標紅色，可按「重新建立寄件單」。

## 本機測試
```bash
cd worker
npm install
cp .dev.vars.example .dev.vars   # 已填好綠界公開的測試帳號
npm run dev                      # http://localhost:8787
```
另開一個終端機在專案根目錄 `npm run dev`，打開 http://localhost:4321/calligraphy/shop/ ，網站會自動連到本機的下單程式，並使用 Turnstile 官方測試金鑰。

測試每日個資清除：`npx wrangler dev --test-scheduled`，再打開 http://localhost:8787/__scheduled
