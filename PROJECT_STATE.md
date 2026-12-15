# 半畝塘｜PROJECT_STATE

最後更新：2026-12-15（對齊 `main @ fa12ad5`；頂部新增期程總覽與 `#5` Phase 1 結論）

> 一項一兩行。已合併進 `main` 的移至「已完成」，討論中或尚未定案的維持在「進行中 / 等決定」。

## 期程總覽（現在要看這裡）

| 階段 | 關鍵項目與狀態 | 備註 |
| :--- | :--- | :--- |
| **現況（穩定上線）** | • 正式站 [palm-pond.vercel.app](https://palm-pond.vercel.app/) 穩定運作，無 open PR<br>• 85 項單元測試全綠、`npm audit` 歸零 | 純前端、無後端、不收集資料 |
| **可選優化（不急）** | • `#5` Phase 1 唯讀健檢已完成（單幀約 0.41 ms；整池快取與為幀率抽 hook 皆為 No-Go）<br>• 僅餘可選的 iPhone 主畫面模式夜雨／關水聲鎖屏耗電真機驗證 | 非阻塞項，有空再看即可 |

## 專案定位

- **半畝塘（Palm Pond）**：純前端錦鯉池 Web App（Vite + React + TypeScript），無後端、不連網、不收集資料，存檔僅置於訪客瀏覽器 `localStorage`（`palm-pond-v1`）。
- **正式部署**：Vercel 自動部署（https://palm-pond.vercel.app/ ）。

## 進行中 / 等決定

- **效能優化盤點（Issue `#5`，部分完成：Phase 1 健檢完成｜剩可選真機驗收）**：Phase 1 實測 `fa12ad5` 白天 8 隻魚平均 `0.41 ms／幀`（遠低於 16.67 ms 預算），判定整池 OffscreenCanvas 快取與為幀率抽手勢 hook 皆為 No-Go；後續僅留可選的 iPhone 主畫面模式夜雨合成與關水聲鎖屏耗電真機量測（目前無 open PR）。

## 已完成（已合進 `main`）

- **iPhone 靜音水聲與 emoji 截字（PR `#4`，已合進 `main @ fa12ad5`，11/30）**：開水聲時於 Safari 16.4+ 切換 `navigator.audioSession.type` 為 `playback`（關閉或離開頁面還原 `auto`）；魚名改以 grapheme 截 12 字（上限 48 UTF-16 單位），避免切半 emoji。
- **安全性與 iOS 音訊加固（PR `#3`，已合進 `main @ 6d84c6d`，11/30）**：備份碼匯入濾除控制／雙向覆寫字元、丟棄重複／超長 ID、限制上限 64KB 與 400 天紀錄；補上 iOS AudioContext `interrupted` 狀態喚醒；`vercel.json` 加入 CSP／X-Frame-Options／nosniff／Referrer-Policy／Permissions-Policy／COOP 安全標頭；升級開發套件使 `npm audit` 漏洞歸零。
- **iOS PWA 版面與字型修正（PR `#1`、`#2`，已合進 `main @ 52c7ab5`，11/29）**：載入 Google Fonts Noto Serif TC 明體、更換雙鯉 PWA 圖示（192/512 + maskable）、修正 iOS 主畫面模式底部空白（`100lvh`）與直書標題裁切。
- **核心模組拆分與單元測試（`2411ee8`、`ff72983`，11/29）**：將 `Pond.tsx` 拆出 `PondStatus.tsx`、`roster.ts`、`visit.ts`；現行 `main` 共 11 測試檔、85 項測試全數通過。

## 維護與檢查

- 驗證指令：`npx tsc -b`、`npm run lint`、`npm test`、`npm run build`。
- 數值與設定集中於 `src/pond/constants.ts`；玩法在 `src/pond/engine.ts`、繪製在 `src/pond/draw.ts`、存檔在 `src/pond/store.ts`。
