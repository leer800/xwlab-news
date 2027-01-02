// xwlab.win 多语言核心（阶段一，2027-01-02 规格 docs/I18N_PHASE1_SPEC.md）
// 四语：zh（无前缀）/ zh-tw / en / ja；字典单一事实源 src/locales/*.json
import zh from "./locales/zh.json";
import zhTw from "./locales/zh-tw.json";
import en from "./locales/en.json";
import ja from "./locales/ja.json";

export const DEFAULT_LANG = "zh";
export const X_DEFAULT_LANG = "en";
export const SUPPORTED_PREFIXES = ["zh-tw", "en", "ja"];

export const LANG_META = {
  zh: { prefix: "", htmlLang: "zh-CN", hreflang: "zh-Hans", ogLocale: "zh_CN", label: "简体中文" },
  "zh-tw": { prefix: "/zh-tw", htmlLang: "zh-Hant", hreflang: "zh-Hant", ogLocale: "zh_TW", label: "繁體中文" },
  en: { prefix: "/en", htmlLang: "en", hreflang: "en", ogLocale: "en_US", label: "English" },
  ja: { prefix: "/ja", htmlLang: "ja", hreflang: "ja", ogLocale: "ja_JP", label: "日本語" },
};

const DICTS = { zh, "zh-tw": zhTw, en, ja };

export function parseLangPath(pathname) {
  const match = pathname.match(/^\/(zh-tw|en|ja)(?=\/|$)(.*)$/);
  if (!match) return { lang: DEFAULT_LANG, innerPath: pathname || "/" };
  return { lang: match[1], innerPath: match[2] || "/" };
}

export function t(lang, key) {
  return DICTS[lang]?.[key] ?? DICTS.zh[key] ?? key;
}

export function getClientDict(lang, innerPath = "") {
  const dict = { ...(LOCALES[lang]?.client || {}) };
  // 阶段三：码池运行时文案仅在 /pool/* 页面注入，其余页面零膨胀
  if (innerPath === "/pool" || innerPath.startsWith("/pool/")) {
    Object.assign(dict, LOCALES[lang]?.pool_client || {});
  }
  return dict;
}

export function buildLocalizedUrl(origin, lang, innerPath, search = "") {
  const clean = innerPath.startsWith("/") ? innerPath : `/${innerPath}`;
  return `${origin}${LANG_META[lang].prefix}${clean}${search}`;
}

export function buildHreflangTags(origin, innerPath) {
  const clean = innerPath.startsWith("/") ? innerPath : `/${innerPath}`;
  const links = Object.entries(LANG_META).map(
    ([lang, meta]) =>
      `<link rel="alternate" hreflang="${meta.hreflang}" href="${origin}${meta.prefix}${clean}">`
  );
  links.push(
    `<link rel="alternate" hreflang="x-default" href="${origin}${LANG_META[X_DEFAULT_LANG].prefix}${clean}">`
  );
  return links.join("\n");
}

function safeInlineJson(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

const I18N_CSS = `<style>
:lang(zh-Hant){font-family:"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}
:lang(ja){font-family:"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif}
[lang="zh-CN"]{font-family:"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif}
.xw-lang-menu{position:fixed;top:14px;right:14px;z-index:1000;
 font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.xw-lang-trigger{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;
 cursor:pointer;list-style:none;color:#44403c;background:rgba(255,255,255,.72);
 border:1px solid rgba(0,0,0,.08);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
 box-shadow:0 4px 16px rgba(0,0,0,.08)}
.xw-lang-trigger::-webkit-details-marker{display:none}
@media(prefers-color-scheme:dark){.xw-lang-trigger{color:#e7e5e4;background:rgba(32,28,23,.72);border-color:rgba(255,255,255,.12)}}
.xw-lang-popover{position:absolute;top:calc(100% + 8px);right:0;min-width:176px;
 border-radius:20px;padding:8px 0;background:rgba(255,255,255,.82);
 backdrop-filter:blur(20px) saturate(160%);-webkit-backdrop-filter:blur(20px) saturate(160%);
 border:1px solid rgba(255,255,255,.6);box-shadow:0 18px 44px rgba(0,0,0,.16)}
@media(prefers-color-scheme:dark){.xw-lang-popover{background:rgba(32,28,23,.85);border-color:rgba(255,255,255,.14)}}
.xw-lang-item{display:flex;align-items:center;min-height:44px;padding:0 16px 0 12px;
 color:inherit;text-decoration:none;font-size:15px}
.xw-lang-item:hover{background:rgba(234,88,12,.08)}
.xw-lang-check{display:inline-block;width:24px;flex:none;opacity:0;color:#ea580c;font-weight:800}
.xw-lang-item[aria-current="true"] .xw-lang-check{opacity:1}
.xw-lang-item[aria-current="true"]{font-weight:700}
</style>`;

function langSwitchHtml(lang, innerPath, search) {
  const items = Object.entries(LANG_META)
    .map(([l, meta]) =>
      `<a class="xw-lang-item" role="menuitem" href="${buildLocalizedUrl("", l, innerPath, search)}" data-lang-switch="${l}"${
        l === lang ? ' aria-current="true"' : ""
      }><span class="xw-lang-check" aria-hidden="true">✓</span><span>${meta.label}</span></a>`)
    .join("");
  return `<details class="xw-lang-menu" data-lang-menu>` +
    `<summary class="xw-lang-trigger" aria-label="Language">` +
    `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">` +
    `<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5a14.5 14.5 0 0 1 0 19M12 2.5a14.5 14.5 0 0 0 0 19"/></svg></summary>` +
    `<div class="xw-lang-popover" role="menu">${items}</div></details>` +
    `<script src="/js/i18n-client.js" defer></script>`;
}

export function rewriteHtmlResponse(response, { lang, origin, innerPath, search = "" }) {
  const meta = LANG_META[lang];
  const prefix = meta.prefix;
  const canonicalUrl = buildLocalizedUrl(origin, lang, innerPath);
  const bootstrap =
    `<script>window.__XW_LANG__=${safeInlineJson(lang)};` +
    `window.__XW_I18N__=${safeInlineJson(getClientDict(lang, innerPath))};</script>`;

  return new HTMLRewriter()
    .on("html", {
      element(el) {
        el.setAttribute("lang", meta.htmlLang);
        el.setAttribute("data-lang", lang);
      },
    })
    .on("head", {
      element(el) {
        el.append(`${buildHreflangTags(origin, innerPath)}\n${bootstrap}\n${I18N_CSS}`, { html: true });
      },
    })
    .on('link[rel="canonical"]', {
      element(el) { el.setAttribute("href", canonicalUrl); },
    })
    .on('meta[property="og:url"]', {
      element(el) { el.setAttribute("content", canonicalUrl); },
    })
    .on('meta[property="og:locale"]', {
      element(el) { el.setAttribute("content", meta.ogLocale); },
    })
    .on("[data-i18n]", {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        const val = t(lang, el.getAttribute("data-i18n"));
        if (val !== undefined && val !== "") el.setInnerContent(val);
        else if (val === "") el.setInnerContent("");
      },
    })
    .on("[data-i18n-content]", {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        el.setAttribute("content", t(lang, el.getAttribute("data-i18n-content")));
      },
    })
    .on("[data-i18n-placeholder]", {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        el.setAttribute("placeholder", t(lang, el.getAttribute("data-i18n-placeholder")));
      },
    })
    .on("[data-i18n-aria-label]", {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        el.setAttribute("aria-label", t(lang, el.getAttribute("data-i18n-aria-label")));
      },
    })
    .on("a[data-lang-switch]", {
      element(el) {
        const targetLang = el.getAttribute("data-lang-switch");
        if (!LANG_META[targetLang]) return;
        el.setAttribute("href", buildLocalizedUrl("", targetLang, innerPath, search));
        if (targetLang === lang) el.setAttribute("aria-current", "true");
        else el.removeAttribute("aria-current");
      },
    })
    .on("a[href]", {
      element(el) {
        if (lang === DEFAULT_LANG) return;
        if (el.hasAttribute("data-no-prefix") || el.hasAttribute("data-lang-switch")) return;
        const href = el.getAttribute("href");
        if (!href || !href.startsWith("/") || href.startsWith("//")) return;
        if (/^\/(zh-tw|en|ja|api|assets|css|js|img)(?=\/|$)/.test(href)) return;
        if (/\.(xml|rss|json|mp3|m4a|pdf|png|jpe?g|webp|svg|ico|txt|zip)(\?|#|$)/i.test(href)) return;
        el.setAttribute("href", `${prefix}${href}`);
      },
    })
    .on("body", {
      element(el) {
        el.prepend(langSwitchHtml(lang, innerPath, search), { html: true });
      },
    })
    .transform(response);
}
