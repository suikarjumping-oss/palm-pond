---
name: verify
description: 改完 palm-pond 的程式、相依套件或部署標頭後，用一個指令確認沒壞。回報完成前使用。
---

# 驗證

```bash
npm ci
npm run verify
```

依序跑 lockfile、型別、lint、單元測試、建置、真瀏覽器、npm audit，最後逐項列 PASS / FAIL / NOT RUN。
NOT RUN 不是通過，回報時照實寫。改到行為就補一個「改之前會失敗」的測試。

瀏覽器檢查（`scripts/browser-check.mjs`）需要全域的 Playwright；Chromium 路徑可用 `PW_CHROMIUM` 指定。

## 這裡驗不到，要誰看

- iPhone Safari／主畫面模式：底部滿版、靜音鍵下的水聲、接電話或鎖屏回來、雙指縮放——擁有者拿實機看。
- 好不好看（版面、顏色、動畫手感）——擁有者看截圖或 Vercel 預覽。
- 正式站實際送出的標頭——部署後用 `curl -I` 看。
