// xwlab.win 多语言前端轻量工具（阶段一）
(function () {
  var lang = window.__XW_LANG__ || document.documentElement.dataset.lang || "zh";
  var dict = window.__XW_I18N__ || {};
  var LOCALES = { zh: "zh-CN", "zh-tw": "zh-TW", en: "en-US", ja: "ja-JP" };

  window.xwT = function (key, vars) {
    var s = dict[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) {
      s = s.replace("{" + k + "}", vars[k]);
    });
    return s;
  };
  window.xwFormatDate = function (isoStr) {
    var d = new Date(isoStr);
    if (isNaN(d)) return isoStr;
    return new Intl.DateTimeFormat(LOCALES[lang] || "zh-CN",
      { year: "numeric", month: "short", day: "numeric" }).format(d);
  };
  // 阶段二 .en.json 上线后无缝生效；阶段一 404 回落中文原文件
  window.fetchLocalizedJson = function (basePath) {
    if (lang === "zh") return fetch(basePath);
    var localized = basePath.replace(/\.json$/, "." + lang + ".json");
    return fetch(localized).then(function (r) {
      return r.ok ? r : fetch(basePath);
    }).catch(function () { return fetch(basePath); });
  };

  document.addEventListener("click", function (e) {
    var menu = document.querySelector("details[data-lang-menu]");
    if (menu && menu.open && !menu.contains(e.target)) menu.removeAttribute("open");
    var a = e.target.closest && e.target.closest("a[data-lang-switch]");
    if (a) {
      try { localStorage.setItem("xw_lang_pref", a.dataset.langSwitch); } catch (_) {}
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var menu = document.querySelector("details[data-lang-menu]");
    if (menu && menu.open) {
      menu.removeAttribute("open");
      var sum = menu.querySelector("summary");
      if (sum) sum.focus();
    }
  });

  // 首次访问温和提示条：无记录 + 浏览器语言与当前页不一致才出现，绝不自动跳转
  try {
    if (localStorage.getItem("xw_lang_pref") ||
        localStorage.getItem("xw_lang_banner_dismissed")) return;
  } catch (_) { return; }
  var nav = (navigator.language || "").toLowerCase();
  var guess = nav.indexOf("ja") === 0 ? "ja"
    : nav.indexOf("en") === 0 ? "en"
    : (nav.indexOf("zh-tw") === 0 || nav.indexOf("zh-hk") === 0 || nav.indexOf("zh-hant") === 0) ? "zh-tw"
    : nav.indexOf("zh") === 0 ? "zh" : null;
  if (!guess || guess === lang) return;
  var labels = { zh: "简体中文", "zh-tw": "繁體中文", en: "English", ja: "日本語" };
  var prefixes = { zh: "", "zh-tw": "/zh-tw", en: "/en", ja: "/ja" };
  var path = location.pathname.replace(/^\/(zh-tw|en|ja)(?=\/|$)/, "") || "/";
  var bar = document.createElement("div");
  bar.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:64px;z-index:9999;" +
    "background:rgba(28,25,23,.92);color:#e7e5e4;border-radius:999px;padding:8px 8px 8px 18px;" +
    "display:flex;gap:10px;align-items:center;font-size:14px;box-shadow:0 8px 30px rgba(0,0,0,.25);" +
    "max-width:92vw;font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif";
  var text = document.createElement("span");
  text.textContent = window.xwT("lang_banner_text", { lang: labels[guess] });
  var go = document.createElement("a");
  go.href = prefixes[guess] + path + location.search;
  go.textContent = window.xwT("lang_banner_switch");
  go.style.cssText = "background:#ea580c;color:#fff;text-decoration:none;font-weight:700;" +
    "padding:6px 14px;border-radius:999px;white-space:nowrap";
  go.addEventListener("click", function () {
    try { localStorage.setItem("xw_lang_pref", guess); } catch (_) {}
  });
  var dismiss = document.createElement("button");
  dismiss.textContent = window.xwT("lang_banner_dismiss");
  dismiss.style.cssText = "background:none;border:0;color:#a8a29e;cursor:pointer;font-size:13px;white-space:nowrap";
  dismiss.addEventListener("click", function () {
    try { localStorage.setItem("xw_lang_banner_dismissed", "1"); } catch (_) {}
    bar.remove();
  });
  bar.append(text, go, dismiss);
  document.body.appendChild(bar);
})();
