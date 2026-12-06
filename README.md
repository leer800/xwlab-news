# XW News — xwlab.win/news 资讯站

复刻 monk.party/news 的结构（日报 + 实时快讯 + 分类筛选 + RSS），内容由 Muse 每天从互联网抓取热点、筛掉噪音后写成中文要点和「熊窝解读」，全部原创撰写，不转载原文。

## 结构

- `public/index.html` — 页面（日报区、快讯卡片、分类 tab、侧边栏、深色模式）
- `public/data.json` — 当期数据（Muse 每日更新：日报 10 条 + 快讯约 22 条）
- `public/feed.xml` — RSS 输出
- `src/worker.js` — 根域名 Worker：`/` 是熊窝实验室门户页，`/news*` 是资讯站（wrangler.toml 里 `run_worker_first = true` 必须保留，否则静态资源抢先返回、门户页不生效）
- `scripts/fetch_sources.py` — 候选抓取（HN / HF Papers / V2EX / TechCrunch / The Verge / Ars / Simon Willison / Product Hunt / 少数派 / OpenAI / Google AI / MIT Tech Review 的 RSS 与 API）
- `wrangler.toml` — 路由 `xwlab.win/*`（只匹配根域名主机名，pool、digger 等子域名不受影响）

## 首次部署（Frank 在 Windows 上做）

前置：根域名 `xwlab.win` 目前没有 DNS 记录（子域名都正常，唯独根域名解析不了），Worker 路由要生效，必须先给根域名加一条代理记录：

1. Cloudflare Dashboard → xwlab.win → DNS → Add record：
   - Type: `A`，Name: `@`，IPv4: `192.0.2.1`，Proxy status: **Proxied（橙色云朵）**，TTL: Auto
   - （192.0.2.1 是占位 IP，流量实际由 Worker 接管，不会真去连它）
2. 把部署包解压到 `E:\deploy\xwlab-news`
3. PowerShell 里执行（Node 在 D:\Program Files\nodejs）：

```powershell
cd E:\deploy\xwlab-news
npx wrangler login   # 仅首次，会打开浏览器授权
npx wrangler deploy
```

4. 打开 https://xwlab.win/news/ 验证；https://xwlab.win/ 是门户页。

## 每日更新

Muse 每天约 07:40（北京）自动完成：抓取候选 → 筛选编辑 → 生成新的 `data.json` + `feed.xml` → 打包 `xwlab-news-update-YYYYMMDD.zip` 发到聊天里。
Frank 只需：解压覆盖 `E:\deploy\xwlab-news\public\` 里的两个文件，再跑一次：

```powershell
cd E:\deploy\xwlab-news
npx wrangler deploy
```

后续可选升级：把仓库放 GitHub + Actions 自动部署（同股票池模式），即可免掉这一步手动 deploy。
