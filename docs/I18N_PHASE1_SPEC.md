# `xwlab.win` 多语言改造第一阶段实施规格书（AI 编程智能体交接版）

> **用途**：可直接保存为仓库内的 `docs/I18N_PHASE1_SPEC.md` 或 `PLAN.md` 交由编程智能体执行。  
> **技术栈约束**：Cloudflare Workers + Workers Static Assets（`src/worker.js`、`wrangler 4.171`）+ 原生 HTML/CSS/JS（零框架、零构建步骤）+ JSON 数据驱动 + D1/KV + Resend。  
> **阶段一目标**：在不引入构建工具、不破坏现有中文路由与 SEO 权重的前提下，跑通 **简体中文 / 繁體中文 / English / 日本語** 四语路由、边缘 `HTMLRewriter` 改写骨架、语言切换体验，以及**播客栏目「外壳多语言、音频与文字稿保持中文」**模式。

---

## 1. 语言矩阵与 URL 规范

| 语言标识 (`lang`) | URL 前缀 | `html[lang]` | `hreflang` | `og:locale` | 切换器展示文案 | 说明 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `zh`（默认） | 无前缀（`/`） | `zh-CN` | `zh-Hans` | `zh_CN` | `简体中文` | 保持现有全部中文 URL 不变 |
| `zh-tw` | `/zh-tw` | `zh-Hant` | `zh-Hant` | `zh_TW` | `繁體中文` | 须做台港通用术语适配，避免纯字形直转 |
| `en` | `/en` | `en` | `en` | `en_US` | `English` | 同步作为 `x-default` 回落目标（可配置） |
| `ja` | `/ja` | `ja` | `ja` | `ja_JP` | `日本語` | 须单独配置日文字体栈 |

**文案与品牌词规范**：
* **品牌名固定**：`熊窝实验室` 在繁體中文译为 `熊窩實驗室`，在 English 与 日本語 统一保留 `XW Lab`。
* **繁體中文用词校正**：UI 界面勿直接用简转繁字表替代全部文案，例如 `资讯 -> 資訊`、`默认 -> 預設`、`复制 -> 複製`、`播客 -> Podcast`（或与全站品牌一致的 `Podcast / 播客`）、`链接 -> 連結`。
* **静态资源与接口不加前缀**：`/api/*`、CSS/JS/图片/字体/音频/`*.json`/`feed.xml`/`sitemap.xml` 等全部保持根路径，禁止生成多份静态文件副本。

---

## 2. 播客栏目专项规范（参照 `monk.party/podcast/` 模式）

参考 `monk.party/podcast/` 支持四语（简体中文、繁體中文、English、日本語）的处理方式：播客栏目采用**「UI 外壳多语言 + 音频与文字稿保持原版中文」**策略。

1. **必须翻译的部分（UI 外壳）**：
   * 页面标题、`meta[name="description"]`、导航栏、页脚。
   * 播客页 Hero 标题与定位介绍、主持人简介、区块标题（如「最新单集 / 本期要点 / 文字稿 / 往期列表 / 订阅收听 / FAQ」）、播放器按钮与倍速文案、日期格式（使用 `Intl.DateTimeFormat`）。
   * **中文原声提示条**：在播客页顶部或文字稿上方增加一条克制的本地化说明（示例）：
     * `zh-tw`：`本節目為簡體中文語音，下方文字稿保留原版中文。`
     * `en`：`Audio and full transcript are in original Mandarin Chinese.`
     * `ja`：`音声および文字起こしはオリジナルの中国語（簡体字）のまま掲載しています。`
2. **明确不翻译的部分（原版中文保留）**：
   * 播客音频文件、单集文字稿（Transcript）、原文时间戳要点/逐字稿内容。
   * 阶段一 `/zh-tw/podcast/`、`/en/podcast/`、`/ja/podcast/` 均直接拉取现有中文 `episodes.json`，无需拆分文件或改动 Python 定时任务。
3. **HTML 语义与浏览器体验红线**：
   * 渲染中文文字稿及原版正文时，外层容器必须显式标注 `lang="zh-CN"`，确保浏览器选用简体中文字形而非日文/繁体缺字回落，同时让搜索引擎与读屏软件正确识别该区块语种。
   * **禁止**在文字稿容器上添加 `translate="no"`，保留海外访客按需使用浏览器自带划词/整页翻译阅读文字稿的自由。

---

## 3. 严格边界（Phase 1 Scope & Non-Goals）

为防止智能体过度重构，执行时必须遵守以下红线：

* **✅ 本阶段范围（In Scope）**：
  1. 新建多语言核心模块 `src/i18n.js` 与单一事实源字典 `src/locales/{zh,zh-tw,en,ja}.json`。
  2. 更新 `wrangler.jsonc`（或 `wrangler.toml`）的 `assets.run_worker_first` 规则。
  3. 最小侵入改造 `src/worker.js`：解析四语前缀、边缘 `HTMLRewriter` 改写静态壳 HTML、修复 3xx 尾斜杠跳转、向现有 SSR 模板透传 `lang` 并更新 SEO 标签。
  4. 新增前端轻量工具 `public/js/i18n-client.js`（读取注入字典、格式化日期、JSON 兜底拉取、首次访问非侵入式语言提示条）。
  5. 为**门户首页、全局导航/页脚、播客栏目页及播客单集 SSR 页**补齐 `data-i18n` 标记与四语切换器；其他栏目页壳层先走通用路由与导航多语言，正文数据暂平滑兜底中文。
  6. 增加 `:lang(zh-Hant)` / `:lang(ja)` 字体栈与英文防溢出 CSS。
* **❌ 本阶段非目标（Non-Goals，严禁改动）**：
  * 严禁引入 React、Vite、Webpack、Tailwind 编译流程或任何前端打包器。
  * 严禁修改 Python 定时生产流水线（08:20 日报 / 09:10 播客 / 09:32 情报站）及 GEO 生成脚本（留待阶段二）。
  * 严禁翻译播客文字稿、互助池 D1 内的用户提交内容（UGC）。
  * 严禁改动 `pool.xwlab.win` 和 `digger` 两个独立 Worker。
  * 严禁基于访客 IP 或 `Accept-Language` 做强制 `301`/`302` 自动跳转（避免影响搜索引擎抓取中文原站）。

---

## 4. 核心技术方案与代码契约

### 4.1 `wrangler` 配置：`run_worker_first` 精准放行静态资源

Cloudflare Workers Static Assets 支持在 `run_worker_first` 数组中使用全局通配符 `*` 和以 `!/` 开头的排除规则，且排除规则优先级更高，匹配排除规则的静态资源会直接免费由边缘直出、不消耗 Worker 请求配额。

在 `wrangler.jsonc`（或对应 `wrangler.toml`）的 `assets` 段中按以下原则配置：

```jsonc
{
  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "run_worker_first": [
      "/*",
      "!/*.css",
      "!/*.js",
      "!/*.mjs",
      "!/*.json",
      "!/*.xml",
      "!/*.txt",
      "!/*.png",
      "!/*.jpg",
      "!/*.jpeg",
      "!/*.webp",
      "!/*.avif",
      "!/*.gif",
      "!/*.svg",
      "!/*.ico",
      "!/*.woff",
      "!/*.woff2",
      "!/*.mp3",
      "!/*.m4a",
      "!/*.pdf",
      "!/*.map"
    ]
  }
}
```

> **注意**：进入 Worker 的响应不再自动应用静态 `_headers` 文件；如果项目现有 `_headers` 对 HTML 设置了安全头或缓存头，需在 `worker.js` 返回 HTML 时保留等效响应头。

### 4.2 字典结构（单一事实源）

新建 `src/locales/zh.json`、`zh-tw.json`、`en.json`、`ja.json`。将**前端 JS 运行时需要的极少量动态文案**（如复制成功、播放器状态、语言提示条）收口在 `client` 命名空间下，其余静态 DOM 文案扁平或按页面分组存放：

```json
{
  "nav.home": "首页",
  "nav.daily": "日报",
  "nav.podcast": "播客",
  "podcast.title": "播客 - 熊窝实验室",
  "podcast.desc": "熊窝实验室双人视频播客...",
  "podcast.chinese_only_notice": "",
  "client": {
    "copy_done": "已复制",
    "lang_banner_text": "检测到您的浏览器语言为 {lang}，是否切换？",
    "lang_banner_switch": "立即切换",
    "lang_banner_dismiss": "留在当前语言"
  }
}
```

Worker 打包时直接导入这 4 个 JSON，并由 `HTMLRewriter` 把当前语言的 `client` 子集内联注入到 `<head>` 中（`window.__XW_LANG__` 与 `window.__XW_I18N__`），实现**零额外网络请求、零双份字典同步风险**。

### 4.3 `src/i18n.js` 模块契约

智能体需新建 `src/i18n.js`，封装以下能力：

```javascript
import zh from './locales/zh.json';
import zhTw from './locales/zh-tw.json';
import en from './locales/en.json';
import ja from './locales/ja.json';

export const DEFAULT_LANG = 'zh';
export const X_DEFAULT_LANG = 'en';
export const SUPPORTED_PREFIXES = ['zh-tw', 'en', 'ja'];

export const LANG_META = {
  zh: { prefix: '', htmlLang: 'zh-CN', hreflang: 'zh-Hans', ogLocale: 'zh_CN', label: '简体中文' },
  'zh-tw': { prefix: '/zh-tw', htmlLang: 'zh-Hant', hreflang: 'zh-Hant', ogLocale: 'zh_TW', label: '繁體中文' },
  en: { prefix: '/en', htmlLang: 'en', hreflang: 'en', ogLocale: 'en_US', label: 'English' },
  ja: { prefix: '/ja', htmlLang: 'ja', hreflang: 'ja', ogLocale: 'ja_JP', label: '日本語' }
};

const DICTS = { zh, 'zh-tw': zhTw, en, ja };

/**
 * 解析路径前缀，避免误伤 /zh-tw-foo 之类的路径
 */
export function parseLangPath(pathname) {
  const match = pathname.match(/^\/(zh-tw|en|ja)(?=\/|$)(.*)$/);
  if (!match) return { lang: DEFAULT_LANG, innerPath: pathname || '/' };
  return { lang: match[1], innerPath: match[2] || '/' };
}

export function t(lang, key) {
  return DICTS[lang]?.[key] ?? DICTS.zh[key] ?? key;
}

export function getClientDict(lang) {
  return { ...(DICTS.zh.client || {}), ...(DICTS[lang]?.client || {}) };
}

export function buildLocalizedUrl(origin, lang, innerPath, search = '') {
  const clean = innerPath.startsWith('/') ? innerPath : `/${innerPath}`;
  const prefix = LANG_META[lang].prefix;
  return `${origin}${prefix}${clean}${search}`;
}

export function buildHreflangTags(origin, innerPath) {
  const clean = innerPath.startsWith('/') ? innerPath : `/${innerPath}`;
  const links = Object.entries(LANG_META).map(
    ([lang, meta]) =>
      `<link rel="alternate" hreflang="${meta.hreflang}" href="${origin}${meta.prefix}${clean}">`
  );
  const xDefPrefix = LANG_META[X_DEFAULT_LANG].prefix;
  links.push(`<link rel="alternate" hreflang="x-default" href="${origin}${xDefPrefix}${clean}">`);
  return links.join('\n');
}

function safeInlineJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

export function rewriteHtmlResponse(response, { lang, origin, innerPath, search = '' }) {
  const meta = LANG_META[lang];
  const prefix = meta.prefix;
  const canonicalUrl = buildLocalizedUrl(origin, lang, innerPath);
  const bootstrapScript = `<script>window.__XW_LANG__=${safeInlineJson(lang)};window.__XW_I18N__=${safeInlineJson(getClientDict(lang))};</script>`;

  return new HTMLRewriter()
    .on('html', {
      element(el) {
        el.setAttribute('lang', meta.htmlLang);
        el.setAttribute('data-lang', lang);
      }
    })
    .on('head', {
      element(el) {
        el.append(`${buildHreflangTags(origin, innerPath)}\n${bootstrapScript}`, { html: true });
      }
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute('href', canonicalUrl);
      }
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', canonicalUrl);
      }
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        el.setAttribute('content', meta.ogLocale);
      }
    })
    .on('[data-i18n]', {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        const key = el.getAttribute('data-i18n');
        const val = t(lang, key);
        if (val !== undefined) el.setInnerContent(val);
      }
    })
    .on('[data-i18n-content]', {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        const key = el.getAttribute('data-i18n-content');
        el.setAttribute('content', t(lang, key));
      }
    })
    .on('[data-i18n-placeholder]', {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        const key = el.getAttribute('data-i18n-placeholder');
        el.setAttribute('placeholder', t(lang, key));
      }
    })
    .on('[data-i18n-aria-label]', {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        const key = el.getAttribute('data-i18n-aria-label');
        el.setAttribute('aria-label', t(lang, key));
      }
    })
    .on('a[data-lang-switch]', {
      element(el) {
        const targetLang = el.getAttribute('data-lang-switch');
        if (!LANG_META[targetLang]) return;
        el.setAttribute('href', buildLocalizedUrl('', targetLang, innerPath, search));
        if (targetLang === lang) {
          el.setAttribute('aria-current', 'true');
        } else {
          el.removeAttribute('aria-current');
        }
      }
    })
    .on('a[href]', {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        if (el.hasAttribute('data-no-prefix') || el.hasAttribute('data-lang-switch')) return;
        const href = el.getAttribute('href');
        if (!href || !href.startsWith('/') || href.startsWith('//')) return;
        // 跳过已有语言前缀、接口、静态资源与订阅源（如 feed.xml）
        if (/^\/(zh-tw|en|ja|api|assets|css|js|img)(?=\/|$)/.test(href)) return;
        if (/\.(xml|rss|json|mp3|m4a|pdf|png|jpe?g|webp|svg|ico|txt|zip)(\?|#|$)/i.test(href)) return;
        el.setAttribute('href', `${prefix}${href}`);
      }
    })
    .transform(response);
}
```

### 4.4 `src/worker.js` 接入要点与关键避坑

在 `src/worker.js` 入口处执行以下处理流程：

1. **接口直通**：若 `url.pathname.startsWith('/api/')`，直接走原有 API 逻辑（Resend 订阅接口可顺手接收可选的 `locale` 字段，无则默认 `zh`）。
2. **解析语言前缀**：`const { lang, innerPath } = parseLangPath(url.pathname);`
3. **SSR 路由分支**：将原有基于 `url.pathname` 的 SSR 匹配改为基于 `innerPath` 匹配，并把 `{ lang, origin: url.origin, innerPath, search: url.search }` 传入 SSR 渲染函数；SSR 返回 HTML 后同样经过 `rewriteHtmlResponse`（或在模板内直接输出 `html[lang]`、`canonical`、`hreflang` 及外壳翻译，避免重复注入两套 `hreflang`）。
4. **静态 HTML 资产分支（关键防踩坑：3xx 重定向保留前缀）**：
   ```javascript
   const assetUrl = new URL(request.url);
   assetUrl.pathname = innerPath;
   const assetResp = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));

   // 关键避坑：当访问 /en/podcast（无尾斜杠）时，ASSETS 会返回 307/308 Location: /podcast/
   // 必须把语言前缀补回 Location，否则用户会被跳回中文页
   if (lang !== DEFAULT_LANG && assetResp.status >= 300 && assetResp.status < 400) {
     const location = assetResp.headers.get('Location');
     if (location && location.startsWith('/') && !/^\/(zh-tw|en|ja)(?=\/|$)/.test(location)) {
       const headers = new Headers(assetResp.headers);
       headers.set('Location', `${LANG_META[lang].prefix}${location}`);
       return new Response(null, { status: assetResp.status, headers });
     }
     return assetResp;
   }

   const contentType = assetResp.headers.get('content-type') || '';
   if (contentType.includes('text/html')) {
     return rewriteHtmlResponse(assetResp, {
       lang,
       origin: url.origin,
       innerPath,
       search: url.search
     });
   }
   return assetResp;
   ```

### 4.5 前端轻量脚本 `public/js/i18n-client.js`

* 读取 `window.__XW_LANG__ || document.documentElement.dataset.lang || 'zh'`。
* 提供 `window.xwT(key, vars)`、`window.xwFormatDate(isoStr)`。
* 提供 `window.fetchLocalizedJson(basePath)`：阶段二上线 `.en.json` 后可无缝生效；阶段一文件不存在时自动 404 回落到中文原 `basePath`（**播客页直接调用普通 `fetch('/podcast/episodes.json')` 即可，不走多语言 JSON 探测，减少无效 404**）。
* **语言切换记忆与温和提示条**：
  * 监听 `a[data-lang-switch]` 点击，将目标语言写入 `localStorage.setItem('xw_lang_pref', targetLang)`。
  * 仅当 `localStorage` 中无记录（首次访问）且浏览器 `navigator.language` 映射结果与当前页面 `lang` 不一致时，在顶部渲染一条可关闭的切换提示条；点击关闭后记录 `localStorage.setItem('xw_lang_banner_dismissed', '1')`。

### 4.6 HTML 语言切换器与 CSS 排版规范

* **导航栏语言切换器标记**（由服务端 `HTMLRewriter` 自动补齐当前页四语 `href` 和 `aria-current`，无 JS 也能正常跳转和被爬虫抓取）：
  ```html
  <div class="lang-switch" aria-label="Language">
    <a href="/" data-lang-switch="zh">简体中文</a>
    <a href="/zh-tw/" data-lang-switch="zh-tw">繁體中文</a>
    <a href="/en/" data-lang-switch="en">English</a>
    <a href="/ja/" data-lang-switch="ja">日本語</a>
  </div>
  ```
* **CSS 多语言字体与防溢出**：
  ```css
  :lang(zh-Hant) {
    font-family: "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
  }
  :lang(ja) {
    font-family: "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif;
  }
  /* 保持播客原文块在任何语言页面下都用简体字形渲染 */
  [lang="zh-CN"] {
    font-family: "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
  }
  ```
  同时检查顶部导航栏与卡片按钮容器，避免固定像素宽度导致英文长词截断或移动端出现横向滚动条。

---

## 5. 给智能体的分步执行指令（Execution Checklist）

请智能体严格按以下顺序分步推进，**每完成一步在汇报中列出改动文件与自检结果**：

1. **Step 0 · 只读盘点（先摸底，不改代码）**
   * 读取 `wrangler.jsonc` / `wrangler.toml`、`src/worker.js`（梳理全部路由分支、SSR 渲染函数、现有 `canonical` / `og:` 标签与 `_headers`）、门户首页 HTML、播客栏目 HTML 及播客渲染 JS。
   * 输出一份简短的改动清单（涉及哪些文件、哪些现有链接需要加 `data-no-prefix`、播客文字稿 DOM 节点位置），确认无冲突后再进入 Step 1。
2. **Step 1 · 建立字典与核心模块**
   * 创建 `src/locales/{zh,zh-tw,en,ja}.json` 与 `src/i18n.js`。
   * 抽查四语所有 key 完全对齐，无缺失键；核对繁体中文与日文表达自然地道。
3. **Step 2 · 改造路由与 `wrangler` 配置**
   * 更新 `wrangler` 的 `assets.run_worker_first`。
   * 接入 `src/worker.js`（前缀解析、SSR 透传、静态 HTML 改写、3xx 尾斜杠重定向保留语言前缀）。
4. **Step 3 · 改造前端外壳与播客专项**
   * 为门户首页、公共导航/页脚、播客页补齐 `data-i18n*` 属性与语言切换器。
   * 播客页增加中文原声/文字稿提示条，并确保文字稿容器带 `lang="zh-CN"` 且不含 `translate="no"`。
   * 新增并引入 `public/js/i18n-client.js` 与多语言字体/防溢出 CSS。
5. **Step 4 · 本地启动 `wrangler dev` 执行全量验收**
   * 完成下方第 6 节的全部验收项，确保原有中文页面与接口零回归后再提交。

---

## 6. 验收标准（Acceptance Criteria）

智能体交付前必须逐条验证以下结果：

* **路由与状态码**：
  * `/`、`/zh-tw/`、`/en/`、`/ja/` 以及 `/podcast/`、`/zh-tw/podcast/`、`/en/podcast/`、`/ja/podcast/` 全部返回 `HTTP 200`。
  * 访问无尾斜杠路径 `/en/podcast`、`/zh-tw/podcast`、`/ja/podcast` 时，3xx 跳转目标必须保留对应语言前缀（如 `Location: /en/podcast/`），不得回跳中文根路径。
  * 访问不存在路径 `/en/not-exist-404` 返回 `404`，不死循环、不报错 500。
* **SEO 与 HTML 源码校验**（可用 `curl -s` 检查）：
  * 四语页面的 `<html lang="...">` 分别为 `zh-CN`、`zh-Hant`、`en`、`ja`。
  * 每个页面 `<head>` 均包含恰好一套 5 条 `hreflang`（`zh-Hans`、`zh-Hant`、`en`、`ja`、`x-default`），无重复注入。
  * `<link rel="canonical">` 与 `og:url` 均指向**当前语言版本自身的完整 URL**，而非全部指向中文版。
* **链接与切换器**：
  * 在 `/en/podcast/?ep=17` 页面上，点击繁體中文/日本語/简体中文切换器，分别跳转至 `/zh-tw/podcast/?ep=17`、`/ja/podcast/?ep=17`、`/podcast/?ep=17`（保留当前路径与参数）。
  * 站内导航链接自动带有当前语言前缀；外链（如 `https://pool.xwlab.win`）、RSS `feed.xml` 与 `/api/*` 保持原样不加前缀。
* **播客专项核验**：
  * 切换至 `/zh-tw/podcast/`、`/en/podcast/`、`/ja/podcast/` 时，页头、简介、板块标题、日期格式与中文原声提示条均已正确本地化。
  * 播客音频播放正常，文字稿保持原版简体中文，其包裹元素带有 `lang="zh-CN"` 且无 `translate="no"`。
* **性能与零回归**：
  * 静态资源（`.css`、`.js`、`.json`、图片）请求直接命中 Static Assets，不触发 `HTMLRewriter`。
  * 桌面端与移动端（375px 宽）切换四语浏览无横向滚动条、导航无文字重叠；现有中文首页、日报、情报站、互助池及 `/api/*` 功能与上线前一致。