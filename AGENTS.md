# palm-pond

- 公開 repo：程式、commit、文件都不能放任何個人資訊。
- `main` 一推就由 Vercel 上線。
- 存檔在訪客的 localStorage `palm-pond-v1`，舊存檔和舊備份碼（`POND1:`）要一直讀得回來。
- `vercel.json` 的 CSP 很緊：新增外部來源、worker、inline style 屬性前先確認，`npm run verify` 會抓違規。
- 版面、顏色、字、文案、動畫的改動要先問過擁有者。
- 改完跑 `npm run verify`（見 `.claude/skills/verify/SKILL.md`）。現況與待決事項看 `PROJECT_STATE.md`。
