# GitHub + Actions 自动部署 — 一次性设置（约 10 分钟）

设置完成后：Muse 每天把新一期数据推到仓库 → Actions 自动 deploy 到 Cloudflare → Frank 什么都不用做。

## 第 1 步：建仓库并上传代码

1. 打开 https://github.com/new （无痕窗口登 leer800）
   - Repository name：`xwlab-news`
   - Visibility：Private（私有，推荐）或 Public 都行
   - **不要**勾 Add a README / .gitignore / license（保持空仓库）
   - 点 Create repository
2. 空仓库页面点 **uploading an existing file**
3. 把本包解压出的 `xwlab-news` 文件夹里的**全部文件和文件夹**拖进上传区（包括 `.github` 文件夹——它是隐藏文件夹，解压后看不到的话，在资源管理器里打开「查看 → 显示 → 隐藏的项目」）
   - 应包含：`wrangler.toml`、`package.json`、`package-lock.json`、`.gitignore`、`README.md`、`SETUP-GITHUB.md`、`src/`、`public/`、`scripts/`、`.github/`
4. 页面下方 Commit changes

> 如果拖拽上传 `.github` 实在不顺，改用本地 git 推送：见文末附录。

## 第 2 步：拿 Cloudflare Account ID

PowerShell 里（任意目录）：

```
npx wrangler whoami
```

输出里有一行 `Account ID`，是一串 32 位字符，第 3 步要用。wrangler 已经登录过，这条直接能跑。

## 第 3 步：建 Cloudflare API Token

无痕窗口登 Cloudflare 控制台：

1. 右上角头像 → **My Profile** → 左侧 **API Tokens** → **Create Token**
2. 找到模板 **Edit Cloudflare Workers**，点 **Use template**
3. 页面下方 Zone Resources：选 Include → Specific zone → **xwlab.win**
4. 其余不动，点 **Continue to summary** → **Create Token**
5. 生成的 token 只显示一次，先复制保存到记事本（下一步要用）

## 第 4 步：把两个密钥填进 GitHub 仓库

仓库页面 → **Settings** → 左侧 **Secrets and variables** → **Actions** → **New repository secret**，加两条：

| Name | Secret |
|---|---|
| `CLOUDFLARE_API_TOKEN` | 第 3 步的 token |
| `CLOUDFLARE_ACCOUNT_ID` | 第 2 步的 Account ID |

## 第 5 步：给 Muse 一个只能碰这个仓库的推送令牌

让 Muse 每日 cron 能把新数据 commit 进仓库：

1. GitHub 头像 → **Settings** → 最下方 **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**
2. Token name：`xwlab-news-push`；Expiration：选 1 年
3. Repository access：**Only select repositories** → 勾 `xwlab-news`
4. Permissions → Repository permissions → **Contents** 改为 **Read and write**（其余不动）
5. Generate token，复制后通过 Muse 发的安全录入框交给 Muse（不要贴在聊天里）

## 第 6 步：验证

做完 1–4 步告诉 Muse，Muse 会手动触发一次 Actions（workflow_dispatch）验证全链路；第 5 步的令牌到位后，Muse 试推一次并把每日 cron 切成自动推送模式。

---

## 附录：本地 git 推送（替代第 1 步的网页上传）

```powershell
cd E:\deploy\xwlab-news
git init
git add -A
git commit -m "init: XW News site + daily data"
git branch -M main
git remote add origin https://github.com/leer800/xwlab-news.git
git push -u origin main
```

（首次 push 会弹 GitHub 登录，用无痕窗口里已登录的账号授权，或用第 5 步的令牌当密码。）
