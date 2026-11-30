# calligraphy · 書法代寫作品集網站

網站網址：https://alex-zhuang0411.github.io/calligraphy/

使用 [Astro](https://astro.build) 建置，push 到 `main` 後由 GitHub Actions 自動發布到 GitHub Pages。

## 常改的地方

| 想改什麼 | 檔案 |
|---|---|
| 網站名稱、標語、LINE 連結、IG | `src/site.config.ts` |
| 服務項目文字、委託流程 | `src/data/services.ts` |
| 關於我 | `src/pages/about.astro` |
| 顏色、字體、字級 | `src/styles/global.css` |
| 選購商品、價格、運費、免運門檻、截止日 | `src/data/shop.ts` |

## 線上選購（綠界）

選購頁在 `/shop`，付款與超商寄件由 `worker/` 裡的小程式處理（部署在 Cloudflare Workers）。
上線步驟、出貨方式請看 [worker/README.md](worker/README.md)。

## 新增一件作品

1. 把作品圖放進 `src/assets/works/`，檔名用英文小寫，例如 `chunlian-2027-01.jpg`
2. 在 `src/content/works/` 新增同名的 `.md` 檔：

```markdown
---
title: 春聯「五福臨門」
titleEn: Spring Couplet — Five Blessings at the Door
category: chunlian        # chunlian 春聯／heartsutra 心經框／custom 客製作品
image: ../../assets/works/chunlian-2027-01.jpg
alt: 紅紙上以行書書寫的春聯「五福臨門」
script: 行書
size: 35 × 135 cm
material: 灑金紅宣
year: 2027
featured: true            # true = 放在首頁精選
order: 10                 # 數字越大排越前面
---

作品說明寫在這裡。
```

3. Push 到 `main`，約 1～2 分鐘後網站自動更新。

> 圖片請放**網頁用的版本**（長邊約 2000px、可加浮水印），高解析原檔不要放進 repo。

## 設計規則

- 主題：墨黑 `#0b0b0c` × 香檳金 `#c8a96a`
- 中英雙語：英文排在中文下方，字級為中文的 0.75 倍（中文 16 → 英文 12）

## 版權

網站程式碼可自由參考；**所有書法作品圖片版權所有，未經同意不得轉載或使用。**
