# `xwlab.win` 多语言改造第二阶段实施规格书（AI 编程智能体交接版）

> **前置依赖**：阶段一（`docs/I18N_PHASE1_SPEC.md`）已上线，四语路由（`/`、`/zh-tw/`、`/en/`、`/ja/`）、`src/i18n.js`、`HTMLRewriter` 边缘改写与 `public/js/i18n-client.js` 均已就绪。  
> **技术栈约束**：延续零框架、零构建步骤的原生 HTML/CSS/JS + Cloudflare Workers Static Assets（`wrangler 4.171`）+ JSON 数据驱动 + Python 定时生产流水线。  
> **阶段二目标**：
> 1. 将语言切换器由右下角悬浮 pill 升级为仿 `monk.party` 的**顶部导航地球图标 + 毛玻璃下拉菜单**样式。
> 2. 建立 Python 通用增量翻译引擎并接入每日定时流水线（08:20 日报、09:10 播客、09:32 情报站），**播客仅翻译单集标题与一句话摘要，音频与文字稿严格保留中文**。
> 3. 接通 Worker SSR 详情页与前端列表页的多语言数据渲染，补齐其余栏目外壳翻译及 Resend 订阅 `locale` 字段。
> 4. 升级 `sitemap.xml`（四语 `xhtml:link` 互指）与多语言 GEO 文件（`llms.txt`）。

---

## 1. 严格边界（Phase 2 Scope & Non-Goals）

* **✅ 本阶段范围（In Scope）**
  1. 全站语言切换器 UI 重构（顶部右侧地球图标按钮 + 毛玻璃浮层菜单），移除阶段一的右下角悬浮 pill。
  2. 新增 `scripts/translate_json.py` 与术语表 `scripts/i18n_glossary.json`，接入日报、播客、情报站 Python 生产脚本。
  3. Worker SSR 详情页（日报 / 播客单集 / 优惠详情）按 `lang` 读取对应翻译数据并完善 JSON-LD `inLanguage`。
  4. 前端列表页切入 `fetchLocalizedJson`（播客采用元数据叠加合并），补全日报、情报站、技能库、Invest、小工具、互助池外壳的 `data-i18n` 字典。
  5. Resend 订阅接口接收并存储 `locale` 字段（向后兼容，缺省为 `zh`）。
  6. Python 产出带四语 `xhtml:link` 的 `sitemap.xml` 及多语言 `llms.txt`。
* **❌ 本阶段非目标（Non-Goals，严禁改动）**
  * 严禁引入任何前端框架或打包构建工具。
  * 严禁翻译播客音频、播客文字稿（Transcript）及互助池 D1 内的用户提交内容（UGC）。
  * 严禁改动 `pool.xwlab.win` 和 `digger` 两个独立 Worker。
  * 严禁翻译失败时阻塞或中断中文版每日定时发布流程。
  * 严禁基于 IP 或 `Accept-Language` 做强制 301/302 自动跳转。

---

## 2. 语言切换器 UI 升级（仿 `monk.party` 样式）

参考 `monk.party` 系列页面（新闻、播客、宇宙门户）的顶部导航交互规范，彻底替换阶段一的右下角悬浮 pill，消除移动端与底部播放器/浏览器工具栏的重叠风险。

### 2.1 视觉与交互规范

* **触发入口（顶部右侧操作区）**
  * 放置于页面顶部 Header 右侧工具按钮组中，与主题切换等图标按钮并排对齐，全站各栏目保持统一位置与视觉节奏。
  * 采用圆角矩形图标按钮（建议触控尺寸 `36px × 36px` 或 `40px × 40px`，`border-radius: 10px–12px`），浅色模式下为低饱和半透明浅灰底配细微描边，深色模式自适应半透明深灰底，内置 `18px–20px` 极细线条地球 SVG 图标。
* **展开浮层（毛玻璃下拉菜单）**
  * 锚定于地球图标按钮正下方右对齐（`position: absolute; top: calc(100% + 8px); right: 0; z-index: 1000`），避免超出移动端右侧视口。
  * 容器采用大圆角毛玻璃卡片风格（`border-radius: 18px–22px`、`min-width: 176px`、`padding: 8px 0`、`backdrop-filter: blur(20px) saturate(160%)`、含 `-webkit-backdrop-filter` 前缀），配柔和外投影与 1px 半透明高光边框。
* **菜单项排布**
  * 垂直列出四语原生名称：`简体中文`、`繁體中文`、`English`、`日本語`，每行预留宽松点击热区（行高/上下内边距保证单行高度 `44px–48px`）。
  * 左侧固定宽度对勾列（约 `24px`）：仅当前选中语言显示 `✓`，其余语言留白占位，确保四行文字左边界严格垂直对齐。

### 2.2 零 JS 退化与 SEO 友好的 DOM 契约

为了同时兼顾**搜索引擎静态抓取四语链接**和**极简原生交互**，推荐使用原生 `<details>` 语义结构叠加 `i18n-client.js` 轻量增强（点击外部关闭 + `Esc` 关闭 + `localStorage` 记录偏好）：

```html
<details class="xw-lang-menu" data-lang-menu>
  <summary class="xw-icon-btn xw-lang-trigger" aria-label="Language" data-i18n-aria-label="nav.lang_switch">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5"/>
      <path d="M2.5 12h19M12 2.5a14.5 14.5 0 0 1 0 19M12 2.5a14.5 14.5 0 0 0 0 19"/>
    </svg>
  </summary>
  <div class="xw-lang-popover" role="menu">
    <a class="xw-lang-item" role="menuitem" href="/" data-lang-switch="zh"><span class="xw-lang-check" aria-hidden="true">✓</span><span>简体中文</span></a>
    <a class="xw-lang-item" role="menuitem" href="/zh-tw/" data-lang-switch="zh-tw"><span class="xw-lang-check" aria-hidden="true">✓</span><span>繁體中文</span></a>
    <a class="xw-lang-item" role="menuitem" href="/en/" data-lang-switch="en"><span class="xw-lang-check" aria-hidden="true">✓</span><span>English</span></a>
    <a class="xw-lang-item" role="menuitem" href="/ja/" data-lang-switch="ja"><span class="xw-lang-check" aria-hidden="true">✓</span><span>日本語</span></a>
  </div>
</details>
```

**CSS 与 JS 要点**：
* CSS 隐藏 `<summary>` 默认小三角（`list-style: none` 与 `::-webkit-details-marker { display: none; }`）。
* 选中态直接复用阶段一 `HTMLRewriter` 写入的 `aria-current="true"`：
  ```css
  .xw-lang-check { display: inline-block; width: 20px; opacity: 0; }
  .xw-lang-item[aria-current="true"] .xw-lang-check { opacity: 1; }
  .xw-lang-item[aria-current="true"] { font-weight: 600; }
  ```
* `public/js/i18n-client.js` 只需追加监听：`document` 点击在 `details[data-lang-menu]` 外部时自动移除 `open` 属性；按 `Escape` 键时关闭并将焦点交回 `<summary>`。
* 同步清理阶段一注入或写在各页面中的右下角悬浮 pill HTML 与 CSS，避免双切换器并存。

---

## 3. Python 通用增量翻译流水线（`scripts/translate_json.py`）

### 3.1 各栏目数据拆分与播客不重复原则

| 栏目 / 定时任务 | 源文件 | 目标产物 | 允许翻译字段（白名单） | 严格原样保留字段 |
| :--- | :--- | :--- | :--- | :--- |
| **日报（08:20）** | `daily/data.json` | `daily/data.{zh-tw,en,ja}.json` | 日期标题、导语、条目 `title`、`summary`、`highlights`、`tags`（以 Step 0 实查字段为准） | `id`、`slug`、`date`、`url`、`source`、`image`、数字统计 |
| **播客（09:10）** | `podcast/episodes.json` | 见下方防膨胀策略 | **仅**单集 `title` 与一句话摘要字段（如 `summary`/`one_liner`/`intro`） | `audio_url`、`duration`、`date`、`cover`、**完整文字稿（`transcript` 等）严禁翻译** |
| **情报站（09:32）** | 情报站 `data.json` | `data.{zh-tw,en,ja}.json` | 条目 `title`、`summary`、`category`/`tags`、优惠说明（以 Step 0 实查字段为准） | `id`、`slug`、`url`、`promo_code`、价格/汇率/时间戳 |

**播客文字稿防体积膨胀策略（Step 0 查明结构后二选一）**：
* **情况 A（文字稿内嵌在 `episodes.json` 内部）**：严禁把几万字的中文文字稿复制进 4 份 JSON。改为输出轻量级元数据叠加包 `podcast/episodes.meta.{zh-tw,en,ja}.json`，格式为 `{ "<episode_id>": { "title": "...", "summary": "..." } }`（体积仅数 KB），由 Worker SSR 与前端 JS 在读取 `episodes.json` 后按 `id` 覆写 `title` 与摘要，文字稿直接沿用原字段。
* **情况 B（文字稿独立存放于单集文件，`episodes.json` 本身仅含目录卡片）**：直接产出平行文件 `podcast/episodes.{zh-tw,en,ja}.json`，仅白名单翻译 `title` 与一句话摘要，文字稿文件完全不动。

### 3.2 核心机制与工程健壮性要求

1. **模型与配置解耦**：使用标准 OpenAI 兼容 HTTP 接口（支持通过环境变量切换 OpenAI / Gemini / DeepSeek / 智谱 GLM）：
   * `I18N_API_BASE`、`I18N_API_KEY`、`I18N_MODEL`
   * 命令行支持 `--target {daily|podcast|intel}`、`--langs zh-tw,en,ja`、`--recent N`（首次回填可仅翻最近 N 条控制 Token 成本，后续定时增量自然覆盖每日新增）、`--dry-run`（仅统计待译条目数与估算字数，不发 API 请求）。
2. **字段级 SHA-256 指纹缓存**：
   * 缓存文件统一存放于仓库内 `.i18n-cache/{dataset}.{lang}.json`（不污染线上 `public/` 目录下的 JSON 结构）。
   * 对每条记录的白名单源字段做规范化 JSON 序列化并计算 `sha256`；若命中缓存且哈希未变，直接复用已译结果，**零 API 调用、零无意义 Git Diff**。
3. **术语表强制注入（`scripts/i18n_glossary.json`）**：
   * `熊窝实验室` -> `zh-tw`: `熊窩實驗室`；`en` / `ja`: `XW Lab`。
   * `播客` -> `zh-tw`: `Podcast`；`en`: `Podcast`；`ja`: `ポッドキャスト`。
   * 保留原文不译：股票代码、品牌名、技术专有名词（`AI Agent`、`MCP`、`Cloudflare Workers`、`LLM`、`ETF`、`API`、`GEO` 等）。
   * `zh-tw` 显式要求采用台港自然书面用词（資訊、訂閱、複製、連結、預設、提示詞），禁止生硬字面简转繁。
4. **结构化输出与容错（严禁阻塞中文发布）**：
   * 每次批量合并 5–10 条记录调用大模型，开启 JSON 格式约束并按 `id` 严格校验返回条数、字段完整性与非空检查；单批失败自动指数退避重试 3 次。
   * 落盘采用临时文件 + `os.replace` 原子写入，防止中断产生半截损坏 JSON。
   * **非阻塞降级**：在 08:20 / 09:10 / 09:32 原有定时脚本末尾以 `try/except` 或独立非阻断步骤调用翻译；若 API 限流或超时，仅打印清晰告警并保留既有外语文件（新条目由前端/SSR 兜底显示中文），确保中文日报/播客/情报准时推送 GitHub 与部署。

---

## 4. Worker SSR、前端数据接通与全站外壳补齐

### 4.1 Worker SSR 详情页升级（日报 / 播客单集 / 优惠详情）

1. **按 `lang` 加载本地化数据**：
   * SSR 渲染前读取对应语言的 JSON（或播客 `episodes.meta.{lang}.json` 叠加包）；文件或对应条目缺失时，静默回落至中文原数据，绝不返回 500。
   * 可利用 Worker 模块内内存缓存或请求级读取 `env.ASSETS.fetch`（基于静态资产边缘缓存，无冷启动外部网络开销）。
2. **播客单集 SSR 细节**：
   * 页面 `<title>`、`meta[name="description"]`、`og:title`、`og:description`、正文 `<h1>` 及一句话摘要卡片使用目标语言渲染。
   * 文字稿容器保持原文中文并带 `lang="zh-CN"`（严禁加 `translate="no"`），上方保留阶段一已落地的中文原声提示条。
3. **JSON-LD 结构化数据**：
   * 日报与情报详情页的 `Article`/`NewsArticle` 动态写入 `inLanguage`（`zh-CN` / `zh-Hant` / `en` / `ja`）。
   * 播客单集 `PodcastEpisode`：页面描述使用目标语言，关联的 `AudioObject` 显式标记 `"inLanguage": "zh-CN"`，准确告知搜索引擎与 AI 音频原声语种。
4. **防重复标签自检**：确保 SSR 模板与 `HTMLRewriter` 之间不重复输出 `<link rel="canonical">` 和 `hreflang`（每页恰好 1 条 canonical、5 条 hreflang）。

### 4.2 前端列表页与其余栏目外壳补齐

1. **日报与情报站列表页**：将原有的 `fetch('/daily/data.json')` 等调用切换为阶段一预埋的 `window.fetchLocalizedJson(...)`，日期展示统一走 `window.xwFormatDate(...)`。
2. **播客列表页**：先拉取 `episodes.json`，非中文环境下并发拉取 `episodes.meta.{lang}.json`（若走情况 A）按 `id` 覆写单集标题和一句话摘要（若走情况 B 则直接走 `fetchLocalizedJson`）；文字稿展开区继续标注 `lang="zh-CN"`。
3. **补齐全站静态外壳 `data-i18n`**：
   * 依次补全 **日报、情报站、技能库、Invest、小工具、互助池** 的页头、筛选标签、按钮、空状态、页脚与表单提示语，同步扩充 `src/locales/{zh,zh-tw,en,ja}.json` 并保持四语键名 100% 对齐。
   * **互助池边界**：仅翻译页面外壳、状态标签与表单说明；D1 数据库中用户提交的动态文本（UGC）保持原文不机翻。
4. **Resend 邮件订阅 `locale` 透传**：
   * 前端订阅提交时附带 `locale: window.__XW_LANG__ || 'zh'`。
   * `src/worker.js` 订阅接口接收该字段并写入 Resend 联系人属性/分组或备注字段（视现有 Resend SDK/API 调用方式采用最小兼容改造，未传时默认 `'zh'`）。

---

## 5. 多语言 `sitemap.xml` 与 GEO（`llms.txt`）升级

### 5.1 多语言 `sitemap.xml`

改造现有 Sitemap 生成脚本，声明 `xmlns:xhtml="http://www.w3.org/1999/xhtml"`，为每个支持多语言的公开 URL（门户、栏目页、日报/播客/情报详情页）输出互指的四语 + `x-default` 链接：

```xml
<url>
  <loc>https://xwlab.win/podcast/</loc>
  <xhtml:link rel="alternate" hreflang="zh-Hans" href="https://xwlab.win/podcast/"/>
  <xhtml:link rel="alternate" hreflang="zh-Hant" href="https://xwlab.win/zh-tw/podcast/"/>
  <xhtml:link rel="alternate" hreflang="en" href="https://xwlab.win/en/podcast/"/>
  <xhtml:link rel="alternate" hreflang="ja" href="https://xwlab.win/ja/podcast/"/>
  <xhtml:link rel="alternate" hreflang="x-default" href="https://xwlab.win/en/podcast/"/>
  <lastmod>2027-01-02</lastmod>
</url>
```

> 同步输出 `/zh-tw/...`、`/en/...`、`/ja/...` 各自对应的 `<url>` 节点（每个节点内部携带相同的 5 条 `xhtml:link` 互指），确保符合 Google 双向互认规范。

### 5.2 多语言 GEO 文件（`llms.txt`）

利用阶段一 `run_worker_first` 已经配置了 `!/*.txt` 静态直出排除规则的优势，直接在静态目录下生成多语言 GEO 文件（零 Worker 算力消耗）：

* `public/llms.txt`（中文主版）：顶部新增多语言导航索引，列出 `/zh-tw/llms.txt`、`/en/llms.txt`、`/ja/llms.txt`。
* `public/zh-tw/llms.txt`、`public/en/llms.txt`、`public/ja/llms.txt`：由 Python GEO 脚本基于翻译后的最新日报/情报/播客元数据自动生成，包含站点定位、栏目入口 URL（带对应语言前缀）、最近更新摘要，并在播客小节注明音频与文字稿为原版中文。

---

## 6. 智能体分步执行清单（Execution Checklist）

请智能体严格按步骤推进，每完成一步输出改动文件清单与自检结果：

1. **Step 0 · 只读盘点（不改代码）**
   * 检查日报 `data.json`、播客 `episodes.json`、情报站 `data.json` 的真实字段结构，明确播客文字稿是否内嵌（定案情况 A 或情况 B）。
   * 梳理三个定时 Python 脚本（08:20 / 09:10 / 09:32）、现有 GEO/`sitemap.xml` 生成脚本、所有栏目 HTML 头部导航结构及 Resend 订阅接口实现。
   * 输出字段白名单映射表与改动计划，确认无冲突后进入 Step 1。
2. **Step 1 · 语言切换器 UI 升级（仿 `monk.party`）**
   * 全站统一替换为顶部右侧地球图标 `<details>` + 毛玻璃下拉菜单，彻底移除右下角悬浮 pill。
   * 在 `public/js/i18n-client.js` 补齐点击外部关闭与 `Esc` 关闭逻辑，自测明暗模式与 375px 移动端显示。
3. **Step 2 · Python 增量翻译模块与定时流水线接入**
   * 实现 `scripts/i18n_glossary.json` 与 `scripts/translate_json.py`（含 `sha256` 缓存、`--dry-run`、`--recent`、原子写入、非阻塞降级）。
   * 先用 `--dry-run` 和 `--recent 3` 试跑日报、播客、情报站并人工/脚本校验产物格式；确认无误后接入每日定时任务。
4. **Step 3 · Worker SSR、前端数据渲染与其余栏目外壳**
   * 改造 SSR 详情页读取多语言数据并输出正确 `inLanguage` 与播客中文文字稿隔离。
   * 日报、情报站、播客前端切入本地化数据拉取/元数据合并。
   * 补齐其余栏目外壳 `data-i18n` 与四语字典对齐；接入 Resend 订阅 `locale` 透传。
5. **Step 4 · 多语言 `sitemap.xml` 与 GEO（`llms.txt`）**
   * 改造生成脚本，产出带 `xhtml:link` 的 `sitemap.xml` 与 `public/{zh-tw,en,ja}/llms.txt`。
6. **Step 5 · 本地 `wrangler dev` 全量验收**
   * 逐条通过下方第 7 节验收清单后再提交与部署。

---

## 7. 验收标准（Acceptance Criteria）

* **UI 切换器专项**
  * 全站所有栏目页面顶部右侧均展示一致的圆角矩形地球图标按钮，右下角悬浮 pill 已彻底移除。
  * 点击地球图标展开毛玻璃浮层，四语左对齐且当前语言前显示 `✓`；点击页面空白处或按 `Esc` 正常收起；在 375px 移动端不超出屏幕右边界、不遮挡底部播放器和浏览器底栏。
  * 禁用浏览器 JS 时点击地球图标仍可展开原生 `<details>` 并正常点击四语链接跳转（保留当前路径与查询参数）。
* **Python 翻译流水线专项**
  * 二次连续运行 `translate_json.py` 时缓存命中率 100%，新增 API 请求数为 0，无多余 Git Diff。
  * 播客翻译产物仅包含翻译后的单集标题与一句话摘要，**文字稿内容与音频链接零修改**；JSON 内所有 URL、日期、ID、优惠码均与中文源完全一致。
  * 模拟传入错误 `I18N_API_KEY` 运行流水线：翻译模块记录错误并优雅退出，原有中文内容生成与发布流程不受阻断。
* **SSR 与前端渲染专项**
  * 访问 `/en/daily/`、`/ja/daily/`、`/zh-tw/daily/` 及对应情报站与 SSR 详情页，列表与正文均展示对应语言内容，源码中 `canonical` 仅 1 条、`hreflang` 恰好 5 条、`inLanguage` 匹配当前语言。
  * 访问 `/en/podcast/` 与 `/ja/podcast/` 及其单集详情页：单集标题和一句话摘要为英文/日文，展开文字稿为原版简体中文且包裹元素带 `lang="zh-CN"`、无 `translate="no"`。
  * 日报、情报站、技能库、Invest、小工具、互助池外壳四语切换无残留未译 key；互助池 D1 用户内容保持原文；Resend 订阅提交成功并正确携带 `locale`。
* **Sitemap 与 GEO 专项**
  * `curl -s https://xwlab.win/sitemap.xml` XML 语法合法，包含四语互指 `xhtml:link`。
  * `/llms.txt`、`/zh-tw/llms.txt`、`/en/llms.txt`、`/ja/llms.txt` 均返回 `HTTP 200` 且由 Static Assets 直接响应（不触发 HTMLRewriter）。