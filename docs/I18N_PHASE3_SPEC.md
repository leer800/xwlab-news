# `xwlab.win` 多语言改造第三阶段实施规格书：码池专项（AI 编程智能体交接版）

> **前置依赖**：阶段一（`docs/I18N_PHASE1_SPEC.md`）与阶段二（`docs/I18N_PHASE2_SPEC.md`）已上线，四语路由、顶部地球毛玻璃切换器、`src/i18n.js`、`HTMLRewriter` 与 `public/js/i18n-client.js` 均已就绪。  
> **技术栈约束**：Cloudflare Workers（`src/worker.js`、`wrangler 4.171`）+ Workers Static Assets + 原生 HTML/CSS/JS（零框架、零构建）+ Cloudflare D1 + KV。  
> **阶段三目标**：在码池（`/pool/` 及 `/pool/:slug/`，含演示池 `/pool/demo-ai-2027/`）正式上线前，一次性补齐 **简体中文 / 繁體中文 / English / 日本語** 四语能力，包括 D1 池元数据多语言、防误译邀请码保护、API 结构化错误码、上线前 SEO 隔离开关与上线日一键放开机制。

---

## 1. 严格边界（Phase 3 Scope & Non-Goals）

* **✅ 本阶段范围（In Scope）**
  1. 打通 `/pool/` 列表页与 `/pool/:slug/` 详情页（含 `/pool/demo-ai-2027/`）的四语路由、顶部地球毛玻璃切换器、SSR Meta 与 JSON-LD `inLanguage`。
  2. 为 D1 码池元数据表增加非破坏性可选列 `i18n_json`，提供回落解析逻辑，并为现有池（含 `demo-ai-2027`）写入四语初始数据。
  3. 改造 `/api/pool/*` 响应规范：返回稳定机器可读错误码 `code` + 格式化参数 `params`（保留原 `message` 向后兼容），由前端 `xwT()` 映射四语提示。
  4. 按路由按需注入码池前端字典（避免把码池几十条错误/状态文案灌进日报、播客等非码池页面 `<head>`）。
  5. 全面落实邀请码展示与复制区的防浏览器自动翻译保护（`translate="no"` + `notranslate` + 原始值复制）。
  6. 增加上线前 SEO 隔离开关（`POOL_INDEXABLE` 环境变量 + `demo-*` 永久 `noindex`），并预埋上线日 Sitemap/GEO 接入钩子。
* **❌ 本阶段非目标（Non-Goals，严禁改动）**
  * **严禁混淆独立站点**：`pool.xwlab.win`（股票池）是独立 Worker，不在本次改造范围内；本次仅改造主站 `xwlab.win/pool/*`。
  * **后台管理/审核页面不翻译**：码池管理后台仅供站长自用，保持纯中文，无需接入四语路由与字典。
  * 严禁翻译用户捐赠/提交时填写的备注、附言等 UGC 文本（保持原文展示）。
  * 严禁引入任何前端框架、构建步骤或修改现有日报/播客/情报站/Invest 的逻辑。
  * 严禁在未确认前对远程生产 D1 执行任何破坏性表变更（仅允许向后兼容的 `ALTER TABLE ... ADD COLUMN` 迁移脚本，先本地验收再按需应用远程）。

---

## 2. 路由、SSR 与上线前 SEO 隔离规范

### 2.1 四语路径与切换器

* **路由映射**：`/pool/`、`/zh-tw/pool/`、`/en/pool/`、`/ja/pool/` 以及 `/pool/:slug/`、`/zh-tw/pool/:slug/`、`/en/pool/:slug/`、`/ja/pool/:slug/` 全部返回 `HTTP 200`（无效 slug 返回 `404`）。
* **尾斜杠重定向**：访问无尾斜杠路径（如 `/en/pool`、`/ja/pool/demo-ai-2027`）若发生 301/308 规范化跳转，必须保留语言前缀与全部查询参数。
* **语言切换器**：复用阶段二全站统一的顶部右侧地球图标 `<details>` + 毛玻璃浮层，确保在 `/en/pool/demo-ai-2027/` 切换语言时精准跳到对应语言的同一池子详情页。
* **防重复标签**：若 `/pool/:slug/` 为 Worker SSR 输出，须确保 `<link rel="canonical">` 仅 1 条、5 条 `hreflang`（`zh-Hans`、`zh-Hant`、`en`、`ja`、`x-default`）无重复注入，且 `canonical` 与 `og:url` 指向当前语言版完整 URL。

### 2.2 上线前 SEO 隔离与演示池保护

码池当前尚未正式对外上线，须防止搜索引擎提前收录测试页与演示池：

1. **环境变量总闸**：在 `wrangler.jsonc` / `wrangler.toml` 的 `vars` 中新增 `POOL_INDEXABLE = "false"`（上线日改为 `"true"` 即可）。
2. **命中 `noindex` 的条件**：满足以下任一条件时，Worker 必须在响应头写入 `X-Robots-Tag: noindex, nofollow`，并在 HTML `<head>` 写入 `<meta name="robots" content="noindex, nofollow">`：
   * `env.POOL_INDEXABLE !== 'true'`（上线前整个 `/pool/*` 全拦截）；
   * 当前池子为演示池（如 `slug.startsWith('demo-')` 或 D1 中 `is_demo = 1`）——**即使未来正式上线，演示池也永久保持 `noindex`**。
3. **Sitemap 与 `llms.txt` 隔离**：阶段三默认**不将** `/pool/*` 写入 `sitemap.xml` 与 `llms.txt`；仅在生成脚本中预留可选开关（如 `--include-pool`），上线日开启后自动输出非演示公开池的四语 `xhtml:link` 节点与多语言 `llms.txt` 入口。

---

## 3. D1 数据模型扩展与官方池四语方案

### 3.1 向后兼容的 Schema 迁移

Step 0 查明 D1 现有码池表名与列名后，新增一个标准 D1 迁移脚本（如 `migrations/00xx_pool_i18n.sql`）：

```sql
-- 为官方/公开码池表增加可选多语言 JSON 字段（不改动任何现有列）
ALTER TABLE pools ADD COLUMN i18n_json TEXT DEFAULT NULL;
```

> 若 D1 已有用户提交/领取记录表且有统计需求，可按需追加 `locale TEXT DEFAULT 'zh'` 记录操作时的界面语言；该列仅供统计，不影响业务逻辑。

### 3.2 `i18n_json` 数据契约与安全回落

`i18n_json` 仅存储需要展示给用户的官方池描述字段，结构如下（具体键名按 Step 0 实查字段对齐）：

```json
{
  "zh-tw": {
    "name": "AI 2027 演示邀請碼池",
    "subtitle": "流程體驗與領取測試專用池",
    "description": "本池用於展示碼池領取、回饋與捐贈流程，示範碼僅供體驗。",
    "guide": "點擊領取取得一組示範碼，複製後即可前往對應頁面兌換；若已失效請點擊回報。"
  },
  "en": {
    "name": "AI 2027 Demo Invite Pool",
    "subtitle": "Interactive sandbox for testing claims and contributions",
    "description": "A demo pool showcasing how to claim, verify, and contribute invite codes on XW Lab.",
    "guide": "Click Claim to receive a demo code, copy it, and test the redemption flow. Report expired codes to help keep the pool fresh."
  },
  "ja": {
    "name": "AI 2027 デモ招待コードプール",
    "subtitle": "取得・提供フローを試せるデモ用プール",
    "description": "XW Lab の招待コード取得・ステータス報告・提供フローを体験するためのデモプールです。",
    "guide": "「取得」をクリックしてデモコードを受け取り、コピーして動作を確認できます。無効なコードは報告ボタンでお知らせください。"
  }
}
```

**服务端/接口合并 helper（`resolvePoolI18n(row, lang)`）**：
* 当 `lang === 'zh'` 或 `row.i18n_json` 为空时，直接返回原中文列。
* 用 `try { JSON.parse(row.i18n_json) } catch { return {} }` 兜底，防止脏 JSON 导致 500。
* 按字段逐项回落：`localized[field] || row[field]`，并对外隐藏原始 `i18n_json` 大字符串（避免前端或 API 响应携带其余三语冗余数据）。
* **初始种子数据**：本次同步为 `demo-ai-2027`（及 D1 中已存在的其他官方池）写入完整四语 `i18n_json` 更新 SQL，确保交付即四语可用。

### 3.3 UGC 内容边界

* 用户捐赠邀请码时填写的备注、附言、昵称等 UGC 字段**严禁机翻**，原样展示。
* UGC 文本节点**不加** `translate="no"`，保留海外用户用浏览器划词/整页翻译阅读附言的自由。

---

## 4. API 结构化错误码与响应契约

所有 `/api/pool/*` 保持根路径不加语言前缀；读取池列表/详情的接口支持通过查询参数 `?lang=zh|zh-tw|en|ja`（缺省为 `zh`）返回已合并对应语言的池名称与说明。

### 4.1 统一错误码协议（向后兼容）

写操作（领取、捐赠、反馈有效性、人机校验）在出错或限流时，统一返回稳定 `code` + 可选插值参数 `params` + 中文兜底 `message`：

```json
{
  "ok": false,
  "code": "RATE_LIMITED",
  "params": { "seconds": 45 },
  "message": "操作过于频繁，请 45 秒后再试"
}
```

建议标准错误码清单（Step 0 对照 `src/worker.js` 现有分支补全，不遗漏任何返回分支）：

| 错误码 (`code`) | 典型场景 | `params` 示例 |
| :--- | :--- | :--- |
| `POOL_NOT_FOUND` | 池子不存在或已下线 | — |
| `POOL_PAUSED` | 池子已暂停领取/维护中 | — |
| `POOL_EMPTY` | 当前无可用邀请码 | — |
| `ALREADY_CLAIMED` | 当前设备/IP 在冷却期内已领取 | `{ "hours": 24 }` |
| `RATE_LIMITED` | KV 频率限制触发 | `{ "seconds": 60 }` |
| `INVALID_CODE_FORMAT` | 捐赠的码格式不合法或为空 | — |
| `DUPLICATE_CODE` | 捐赠的码已存在于池中 | — |
| `CAPTCHA_FAILED` | Turnstile / 人机校验未通过 | — |
| `FEEDBACK_RECORDED` | 已提交过有效/失效反馈 | — |
| `BAD_REQUEST` | 参数缺失或非法 | — |
| `SERVER_ERROR` | 服务端/D1 异常 | — |

前端收到响应后优先使用 `window.xwT('pool.err.' + res.code, res.params)` 展示本地化提示；若遇到未登记错误码则平滑回落至 `res.message` 或通用错误文案。

---

## 5. 前端保护机制、按需字典与排版规范

### 5.1 邀请码双保险防误译（强制红线）

海外用户浏览中文/双语站点时常开启浏览器整页翻译，含英文单词的邀请码（如 `DEMO-AI-2027-FREE`）极易被浏览器篡改导致复制失败。必须落实双保险：

1. **DOM 级防护**：所有显示邀请码、兑换码、Token、原始兑换链接的元素，必须同时声明：
   ```html
   <code class="pool-code notranslate" translate="no" dir="ltr" data-raw-code="DEMO-AI-2027">DEMO-AI-2027</code>
   ```
2. **复制逻辑防护**：点击「复制」按钮时，严禁读取可能被外部插件篡改的 `el.innerText`，必须从 JS 内存变量或 `el.dataset.rawCode` 写入 `navigator.clipboard.writeText(...)`。

### 5.2 按路由按需注入前端字典（零膨胀设计）

为了不让全站其他页面（门户、日报、播客）被迫加载码池的几十条状态和错误码文案，扩展 `src/i18n.js` 的客户端字典注入能力：

* 在 `src/locales/{zh,zh-tw,en,ja}.json` 中将码池前端运行时文案归入独立的 `pool_client` 命名空间（静态 DOM 文案仍用 `pool.*` 由 `HTMLRewriter` 边缘直译）。
* 修改 `getClientDict(lang, innerPath)`：仅当 `innerPath === '/pool' || innerPath.startsWith('/pool/')` 时，把 `pool_client` 合并进 `window.__XW_I18N__`，其余页面零额外字节开销，且继续维持 4 个 JSON 单一事实源、零额外网络请求。

### 5.3 本地化细节与第三方组件

* **四语核心术语对齐**：
  * `zh`：码池 / 互助码池、领取、捐赠邀请码、复制、已领完、有效、已失效、冷却中
  * `zh-tw`：邀請碼池 / 互助碼池、領取、提供邀請碼、複製、已領完、有效、已失效、冷卻中
  * `en`：Invite Pool、Claim Code、Contribute a Code、Copy、Out of Stock、Worked、Expired、Cooldown
  * `ja`：招待コードプール、コードを取得、コードを提供、コピー、在庫切れ、使えた、無効、クールダウン中
* **时间与数字**：剩余可用数使用 `Intl.NumberFormat`，更新时间/冷却倒计时统一走 `window.xwFormatDate` 或 `Intl.RelativeTimeFormat`。
* **人机校验组件（如已接入 Turnstile）**：Step 0 检查码池表单是否使用 Cloudflare Turnstile；若有，渲染时透传 `language` 参数（`zh-cn` / `zh-tw` / `en` / `ja`），确保验证码提示与页面语言一致。

---

## 6. 智能体分步执行清单（Execution Checklist）

请智能体严格按步骤执行，每步输出改动清单与自检结果：

1. **Step 0 · 只读盘点（不改代码）**
   * 检查 `src/worker.js` 中所有 `/pool*` 与 `/api/pool*` 路由、HTML 静态壳或 SSR 模板、前端 JS/CSS、D1 建表 SQL/现有 schema、KV 限流逻辑以及是否接入 Turnstile。
   * 列出当前 D1 码池表结构、所有接口错误返回分支、现有演示池 `demo-ai-2027` 记录及需加 `translate="no"` 的邀请码节点位置，确认无冲突后进入 Step 1。
2. **Step 1 · D1 迁移脚本与四语种子数据**
   * 新增非破坏性迁移 SQL 添加 `i18n_json` 列，并编写 `demo-ai-2027`（及其他已有官方池）的四语更新 SQL。
   * 在本地 D1（`wrangler d1 migrations apply --local`）执行并验证查询无误；**远程 D1 命令仅列出说明，待用户确认后再执行**。
3. **Step 2 · `src/i18n.js` 扩展、API 错误码与 SEO 隔离**
   * 扩充 `src/locales/{zh,zh-tw,en,ja}.json`（静态 `pool.*` + 运行时 `pool_client.*`），确保四语键名 100% 对齐。
   * 升级 `getClientDict(lang, innerPath)` 实现码池按需注入。
   * 改造 `/api/pool/*` 返回结构化 `code` + `params` + 兼容 `message`，详情/列表接口接入 `resolvePoolI18n(row, lang)`。
   * 接入 `POOL_INDEXABLE` 变量与 `demo-*` 永久 `noindex` 逻辑（响应头 + `<meta name="robots">`），并在 Sitemap/GEO 脚本中预埋 `--include-pool` 开关（默认关闭）。
4. **Step 3 · 码池前端页面改造与防误译保护**
   * 为 `/pool/` 与 `/pool/:slug/` 补齐顶部地球毛玻璃切换器、`data-i18n*` 静态壳、前端动态文案 `xwT()` 映射、Turnstile 语言透传（如适用）。
   * 给全部邀请码展示位加上 `translate="no" class="notranslate" dir="ltr"`，并将复制逻辑改为读取原始 `data-raw-code`/JS 变量。
5. **Step 4 · 本地 `wrangler dev` 全量验收**
   * 逐条完成第 7 节全部验收项并汇报结果；待用户确认后应用远程 D1 迁移并部署。

---

## 7. 验收标准（Acceptance Criteria）

* **路由与切换器**
  * `/pool/`、`/zh-tw/pool/`、`/en/pool/`、`/ja/pool/` 以及四语 `/pool/demo-ai-2027/` 均返回 `HTTP 200`；无尾斜杠自动补斜杠且保留语言前缀与查询参数；不存在的 `/en/pool/not-exist-xyz/` 返回 `404`。
  * 在 `/ja/pool/demo-ai-2027/` 点击顶部地球菜单切回 `English` 或 `简体中文`，精准跳至对应语言的同一详情页；全站导航与深色模式排版在 375px 移动端无横向滚动条、无遮挡。
* **D1 多语言与回落**
  * `demo-ai-2027` 在四语页面分别展示对应语言的标题、简介与使用指引；手动清空一条池子的 `i18n_json` 或写入非法字符串时，页面优雅回落中文，零 500 报错。
  * 访问非码池页（如 `/en/news/`）查看源码，确认 `window.__XW_I18N__` 中**不含** `pool_client` 冗余文案。
* **邀请码防误译与 API 错误码**
  * 检查邀请码 DOM 元素均含 `translate="no"`、`notranslate` 和 `dir="ltr"`；即使手动在 DevTools 修改 DOM 显示文本，点击复制写入剪贴板的仍是原始未篡改邀请码。
  * 触发至少 2 种接口异常（如 `POOL_EMPTY` / `RATE_LIMITED` / `INVALID_CODE_FORMAT`）：API 返回结构化 `code`，四语页面分别弹出对应语言的准确提示（含动态秒数/数字插值）。
  * 用户捐赠备注（UGC）保持原文显示，且不带 `translate="no"`。
* **SEO 隔离与上线准备**
  * `POOL_INDEXABLE="false"` 时，`curl -I` 检查 `/pool/` 与 `/en/pool/demo-ai-2027/` 均返回 `X-Robots-Tag: noindex, nofollow`，HTML 含 `<meta name="robots" content="noindex, nofollow">`，且 `canonical` 仅 1 条、`hreflang` 恰好 5 条。
  * 模拟临时设置 `POOL_INDEXABLE="true"`：普通池移除 `noindex`，但 `demo-ai-2027` 依然保留 `noindex, nofollow`。
  * 线上现存 `sitemap.xml` 与 `llms.txt` 在未开启 `--include-pool` 前不包含任何 `/pool/` 链接；中文及四语主站其余栏目零回归。