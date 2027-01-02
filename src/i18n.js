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

export function getClientDict(lang) {
  return { ...(DICTS.zh.client || {}), ...(DICTS[lang]?.client || {}) };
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
.xw-lang-switch{position:fixed;right:14px;bottom:14px;z-index:9999;display:flex;gap:2px;
 background:rgba(28,25,23,.88);border-radius:999px;padding:4px;backdrop-filter:blur(6px);
 font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.xw-lang-switch a{color:#e7e5e4;text-decoration:none;font-size:12.5px;font-weight:600;
 padding:5px 10px;border-radius:999px;white-space:nowrap}
.xw-lang-switch a[aria-current="true"]{background:#ea580c;color:#fff}
.xw-lang-switch a:hover{color:#fff}
@media(max-width:480px){.xw-lang-switch a{padding:5px 7px;font-size:12px}}
</style>`;

function langSwitchHtml(lang, innerPath, search) {
  const links = Object.entries(LANG_META)
    .map(([l, meta]) =>
      `<a href="${buildLocalizedUrl("", l, innerPath, search)}" data-lang-switch="${l}"${
        l === lang ? ' aria-current="true"' : ""
      }>${meta.label}</a>`)
    .join("");
  return `<nav class="xw-lang-switch" aria-label="Language">${links}</nav>` +
    `<script src="/js/i18n-client.js" defer></script>`;
}

export function rewriteHtmlResponse(response, { lang, origin, innerPath, search = "" }) {
  const meta = LANG_META[lang];
  const prefix = meta.prefix;
  const canonicalUrl = buildLocalizedUrl(origin, lang, innerPath);
  const bootstrap =
    `<script>window.__XW_LANG__=${safeInlineJson(lang)};` +
    `window.__XW_I18N__=${safeInlineJson(getClientDict(lang))};</script>`;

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
        el.append(langSwitchHtml(lang, innerPath, search), { html: true });
      },
    })
    .transform(response);
}
