# 工地日誌（第一版）

手機巡場記錄、電腦整理日誌，一鍵產生日報與週報。手機和電腦用同一個網址，可以「加入主畫面」當 App 用。

技術：Vite + React + Supabase（免費方案）＋ GitHub Pages（免費）。

---

## 一、建立 Supabase 資料庫（約 5 分鐘）

1. 到 supabase.com 建一個新專案（免費方案，地區選 Tokyo 或 Singapore 比較快）。
2. 左側 **SQL Editor** → New query → 把 `supabase/schema.sql` 全部貼上 → **Run**。
   - 這會建立所有資料表、權限、照片空間。重複執行也沒關係。
3. 左側 **Project Settings → API**，記下兩個值：
   - Project URL
   - anon public key
4. （建議）**Authentication → Sign In / Providers → Email**：測試期間可以先關掉「Confirm email」，註冊後不用收信就能登入。

## 二、在電腦上跑起來（Codespaces 也可以）

```bash
npm install
cp .env.example .env      # 打開 .env，填入上面兩個值
npm run dev
```

打開畫面上顯示的網址 → 註冊帳號 → 新增案場 → 到「案場設定」建立棟別。

手機測試：同一個 Wi-Fi 下用 `npm run dev -- --host`，手機打開顯示的 Network 網址。
（拍照、加入主畫面等功能要 https，正式部署後才完整。）

## 三、部署到網路上（GitHub Pages，免費）

1. 把整個資料夾推到一個新的 GitHub repo（例如 `site-log`）。
2. repo → **Settings → Secrets and variables → Actions** → 新增兩個 secret：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. repo → **Settings → Pages** → Source 選 **GitHub Actions**。
4. 之後每次推到 `main` 會自動部署，網址是 `https://你的帳號.github.io/site-log/`。
5. Supabase → **Authentication → URL Configuration** → Site URL 填上這個網址。

手機打開網址 → Safari「分享 → 加入主畫面」／Chrome「安裝應用程式」，就會有 App 圖示。

---

## 功能一覽

| 手機 | 電腦 |
|---|---|
| 巡場：選棟別、樓層，看今天記錄 | 每日日誌：記錄表、照片、確認人數、勞安、重要事項 |
| 新增記錄：出工／缺失、工種、人數、內容、照片、轉往其他位置 | 日報：列印成 PDF、下載 Word |
| 材料進場：材料、數量、廠商、送貨單照片 | 週報：自動彙整＋依規則產生摘要、複製資料給 Claude 潤飾 |
| 下拉選單可「＋ 新增」工種、材料、廠商 | 缺失追蹤：指派、狀態、改善後照片 |
| 地下室沒訊號：先存手機，有網路自動上傳 | 物料：盤點、庫存估算、安全庫存提醒 |
| 照片自動壓縮＋日期位置浮水印 | 進度表：點格子切換 還沒做／施工中／完成 |
| | 案場設定：棟別樓層、施工階段與工作、工種、材料、廠商、成員 |

## 角色

- **建立者**：全部功能，可邀請成員
- **可記錄**：新增、修改記錄和設定
- **只能看**：只能看報表

邀請方式：對方先註冊 → 建立者在「案場設定 → 成員」輸入對方 Email。

## 免費方案注意事項

- Supabase 免費方案：資料庫 500 MB、檔案 1 GB。照片會壓縮到約 200～400 KB，大約可以存幾千張。
- Supabase 專案 **一週沒有人使用會被暫停**，在後台按一下就能恢復，資料不會不見。
- iPhone 的離線上傳：要打開 App 才會補傳（iPhone 不允許網頁在背景上傳）。

## 檔案結構

```
supabase/schema.sql      資料表與權限
src/lib/                 資料存取、離線佇列、照片壓縮、樓層計算、報表計算
src/pages/               各頁面
src/components/          手機／電腦外框、可新增的下拉選單
```
