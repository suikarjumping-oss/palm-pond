# PROJECT_STATE

> 一項一兩行。已合併進 `main` 的移至「已完成」，討論中或尚未定案的維持在「進行中 / 等決定」。

## 專案定位

- **半畝塘（Palm Pond）**：純前端錦鯉池 Web App（Vite + React + TypeScript），無後端、不連網、不收集資料，存檔僅置於訪客瀏覽器 `localStorage`（`palm-pond-v1`）。
- **正式部署**：Vercel 自動部署（https://palm-pond.vercel.app/ ）。

## 進行中 / 等決定（2026-12-11 對齊 `main @ fa12ad5`）

- **效能優化盤點（issue #5，討論中／尚未定案）**：`perf(pstack): 第一性原理 100x 渲染與互動效能盤點（靜態圖層快取、每幀配置與手勢解耦）`，目前尚無對應實作 PR。
- **待合併 PR**：目前無 open PR。

## 已完成（已合進 `main`）

- **iPhone 靜音水聲與 emoji 截字（PR #4，已合進 `main @ fa12ad5`，11/30）**：開水聲時於 Safari 16.4+ 切換 `navigator.audioSession.type` 為 `playback`（關閉或離開頁面還原 `auto`）；魚名改以 grapheme 截 12 字（上限 48 UTF-16 單位），避免切半 emoji。
- **安全性與 iOS 音訊加固（PR #3，已合進 `main @ 6d84c6d`，11/30）**：備份碼匯入濾除控制／雙向覆寫字元、丟棄重複／超長 ID、限制上限 64KB 與 400 天紀錄；補上 iOS AudioContext `interrupted` 狀態喚醒；`vercel.json` 加入 CSP／X-Frame-Options／nosniff／Referrer-Policy／Permissions-Policy／COOP 安全標頭；升級開發套件使 `npm audit` 漏洞歸零。
- **iOS PWA 版面與字型修正（PR #1、#2，已合進 `main @ 52c7ab5`，11/29）**：載入 Google Fonts Noto Serif TC 明體、更換雙鯉 PWA 圖示（192/512 + maskable）、修正 iOS 主畫面模式底部空白（`100lvh`）與直書標題裁切。
- **核心模組拆分與單元測試（`2411ee8`、`ff72983`，11/29）**：將 `Pond.tsx` 拆出 `PondStatus.tsx`、`roster.ts`、`visit.ts`；補齊詩句、問候、漂浮物、名冊、來訪與備份還原共 70 項測試。

## 維護與檢查

- 驗證指令：`npx tsc -b`、`npm run lint`、`npm test`、`npm run build`。
- 數值與設定集中於 `src/pond/constants.ts`；玩法在 `src/pond/engine.ts`、繪製在 `src/pond/draw.ts`、存檔在 `src/pond/store.ts`。
