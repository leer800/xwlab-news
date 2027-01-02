// XW News — xwlab.win 根域名 Worker
// 路由：/ -> 门户导航页；/news 与 /news/* -> 资讯站静态资源；
//       /ai-deals 与 /ai-deals/* -> AI 优惠情报站静态资源（路径即资产路径，不剥前缀）；
//       /podcast 与 /podcast/* -> 播客《熊窝说》页面静态资源（同上）；
//       /skills 与 /skills/* -> 熊窝技能库页静态资源（同上）；其余 404
import { parseLangPath, rewriteHtmlResponse, LANG_META, DEFAULT_LANG } from "./i18n.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // 多语言阶段一：解析 /zh-tw /en /ja 前缀，内层逻辑只看 innerPath；
    // API 与静态资源不加前缀。绝不按 IP/Accept-Language 自动跳转。
    const { lang, innerPath } = parseLangPath(url.pathname);
    if (lang !== DEFAULT_LANG && innerPath.startsWith("/api/")) {
      return new Response("Not Found", { status: 404 });
    }
    const innerUrl = new URL(request.url);
    innerUrl.pathname = innerPath;
    const innerHeaders = new Headers(request.headers);
    innerHeaders.set("x-xw-lang", lang);
    const innerReq = new Request(innerUrl.toString(), { method: request.method, headers: innerHeaders, body: request.body });
    const resp = await handle(innerReq, env);
    // 3xx 保留语言前缀（无尾斜杠跳转不得回跳中文页）
    if (lang !== DEFAULT_LANG && resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get("Location");
      if (loc) {
        const locUrl = new URL(loc, url.origin);
        if (locUrl.origin === url.origin &&
            !/^\/(zh-tw|en|ja)(?=\/|$)/.test(locUrl.pathname)) {
          locUrl.pathname = LANG_META[lang].prefix + locUrl.pathname;
          const headers = new Headers(resp.headers);
          headers.set("Location", locUrl.toString());
          return new Response(null, { status: resp.status, headers });
        }
      }
      return resp;
    }
    const ct = resp.headers.get("content-type") || "";
    if (ct.includes("text/html")) {
      return rewriteHtmlResponse(resp, {
        lang, origin: url.origin, innerPath, search: url.search,
      });
    }
    return resp;
  },
};

async function handle(request, env) {
    const url = new URL(request.url);

    // SEO_SSR 详情页服务端渲染（爬虫直接读到正文，见文件末尾）
    if (url.pathname === "/sitemap.xml") return seoSitemap(request, env);
    if (url.pathname === "/INDEXNOW_KEY.txt".replace("INDEXNOW_KEY", INDEXNOW_KEY)) {
      return new Response(INDEXNOW_KEY, { headers: { "content-type": "text/plain" } });
    }
    let mSeo;
    if ((mSeo = url.pathname.match(/^\/news\/(\d{4}-\d{2}-\d{2})\/?$/))) return seoNewsDay(request, env, mSeo[1]);
    if ((mSeo = url.pathname.match(/^\/podcast\/ep\/(\d{4}-\d{2}-\d{2})\/?$/))) return seoEpisode(request, env, mSeo[1]);
    if ((mSeo = url.pathname.match(/^\/ai-deals\/d\/([a-z0-9-]+)\/?$/))) return seoDeal(request, env, mSeo[1]);

    // INVITE_POOL 热点邀请码互助池（2027-01-02 规格）：/pool/<slug>/ 页面 + /api/pools/<slug>/*
    let mPool;
    if ((mPool = url.pathname.match(/^\/api\/pools\/([a-z0-9-]+)\/(stats|claim|submit|feedback)$/)))
      return poolApi(request, env, mPool[1], mPool[2]);
    if ((mPool = url.pathname.match(/^\/pool\/([a-z0-9-]+)\/?$/)))
      return poolPage(request, env, mPool[1]);
    if (url.pathname === "/pool" || url.pathname === "/pool/") return poolIndex(request, env);

    if (url.pathname.startsWith("/tools/")) return env.ASSETS.fetch(request);

    if (url.pathname === "/podcast") {
      url.pathname = "/podcast/";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.startsWith("/podcast/")) {
      // 播客音频须支持 HTTP Range（Apple Podcasts 要求 byte-range，
      // 播放器拖进度/断点续播也靠它）；静态资源绑定会忽略 Range 直接回 200 全量，
      // 故音频请求在 Worker 里手动切片回 206。
      if (url.pathname.startsWith("/podcast/audio/") && url.pathname.endsWith(".mp3")) {
        return serveAudio(request, env);
      }
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/invest") {
      url.pathname = "/invest/";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.startsWith("/invest/")) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/skills") {
      url.pathname = "/skills/";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.startsWith("/skills/")) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/ai-deals") {
      url.pathname = "/ai-deals/";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.startsWith("/ai-deals/")) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/news") {
      url.pathname = "/news/";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.startsWith("/news/")) {
      const assetUrl = new URL(request.url);
      assetUrl.pathname = url.pathname.slice("/news".length) || "/";
      const res = await env.ASSETS.fetch(new Request(assetUrl, request));
      if (res.status === 404 && !assetUrl.pathname.includes(".")) {
        // SPA 兜底：无扩展名的路径回退到首页
        assetUrl.pathname = "/index.html";
        return env.ASSETS.fetch(new Request(assetUrl, request));
      }
      return res;
    }


    if (url.pathname === "/api/subscribe" && request.method === "POST") {
      return subscribe(request, env);
    }

    if (["/llms.txt", "/llms-full.txt", "/robots.txt"].includes(url.pathname)) {
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/") {
      return new Response(PORTAL_HTML, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    return new Response("Not Found", { status: 404 });
}


async function subscribe(request, env) {
  const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
  if (!env.RESEND_API_KEY) return json({ ok: false, error: "not_configured" }, 503);
  let email = "", locale = "zh";
  try {
    const body = await request.json();
    email = String(body.email || "").trim().toLowerCase();
    if (["zh", "zh-tw", "en", "ja"].includes(body.locale)) locale = body.locale;
  } catch { return json({ ok: false, error: "bad_request" }, 400); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ ok: false, error: "invalid_email" }, 400);
  const res = await fetch("https://api.resend.com/contacts", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email, unsubscribed: false, properties: { locale } }),
  });
  if (res.ok) return json({ ok: true }, 200);
  const text = await res.text();
  if (res.status === 409 || /already exists/i.test(text)) return json({ ok: true, duplicate: true }, 200);
  return json({ ok: false, error: "upstream", status: res.status }, 502);
}

async function serveAudio(request, env) {
  const assetRequest = new Request(request.url, { method: "GET" });
  const res = await env.ASSETS.fetch(assetRequest);
  if (!res.ok) return res;

  const body = await res.arrayBuffer();
  const total = body.byteLength;
  const headers = new Headers(res.headers);
  headers.set("accept-ranges", "bytes");
  headers.set("content-type", "audio/mpeg");

  const range = request.headers.get("range");
  const match = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match || (match[1] === "" && match[2] === "")) {
    headers.set("content-length", String(total));
    return new Response(request.method === "HEAD" ? null : body, { status: 200, headers });
  }

  let start, end;
  if (match[1] === "") {
    // 后缀范围 bytes=-N：取最后 N 字节
    const suffix = Number(match[2]);
    if (suffix === 0) return rangeNotSatisfiable(total);
    start = Math.max(total - suffix, 0);
    end = total - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? total - 1 : Math.min(Number(match[2]), total - 1);
  }
  if (start >= total || end < start) return rangeNotSatisfiable(total);

  headers.set("content-range", `bytes ${start}-${end}/${total}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(
    request.method === "HEAD" ? null : body.slice(start, end + 1),
    { status: 206, headers }
  );
}

function rangeNotSatisfiable(total) {
  return new Response(null, {
    status: 416,
    headers: { "content-range": `bytes */${total}`, "accept-ranges": "bytes" },
  });
}

const PORTAL_HTML = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>try{var t=localStorage.getItem("xw-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
<title data-i18n="portal.title">熊窝实验室 · XW Lab</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"熊窝实验室","alternateName":"XW Lab","url":"https://xwlab.win/","sameAs":["https://github.com/leer800","https://github.com/XWLab-tools"]},{"@type":"WebSite","name":"熊窝实验室 · XW Lab","url":"https://xwlab.win/","inLanguage":"zh-CN"}]}</script>
<meta name="description" content="熊窝实验室 XW Lab：在熊窝里折腾 AI 与未来科技。每日 AI 日报、播客《熊窝说》、AI 优惠情报与技能库。">
<meta property="og:title" content="熊窝实验室 · XW Lab">
<meta property="og:description" content="一套会自己长大的系统：资讯每天筛、播客跟着出、情报逐条核。">
<meta property="og:type" content="website">
<meta property="og:url" content="https://xwlab.win/">
<style>
/* v3 融合：v1 浅色底（与子站统一）+ v2 Bento/均衡器/流光字/居中英雄区；
   系统深色时自动切 v2 深墨绿电影感 */
:root{--bg:#faf8f4;--ink:#1c1917;--muted:#78716c;--faint:#a8a29e;
--card:rgba(255,255,255,.72);--card-solid:#fffdf9;--line:#e7e2da;
--acc:#ea580c;--acc2:#f59e0b;--green:#16a34a;--glow:rgba(234,88,12,.14);
--grid:rgba(28,25,23,.05);--shadow:0 1px 2px rgba(28,25,23,.04),0 14px 34px -18px rgba(28,25,23,.22)}
@media (prefers-color-scheme:dark){
 :root{--bg:#0a0f0d;--ink:#f2efe9;--muted:#a3a89f;--faint:#6b7168;
 --card:rgba(255,255,255,.045);--card-solid:#141a16;--line:rgba(255,255,255,.09);
 --acc:#fb923c;--acc2:#facc15;--green:#4ade80;--glow:rgba(251,146,60,.16);
 --grid:rgba(255,255,255,.035);--shadow:0 16px 40px -18px rgba(0,0,0,.75)}}
html[data-theme="light"]{--bg:#faf8f4;--ink:#1c1917;--muted:#78716c;--faint:#a8a29e;--card:rgba(255,255,255,.72);--card-solid:#fffdf9;--line:#e7e2da;--acc:#ea580c;--acc2:#f59e0b;--green:#16a34a;--glow:rgba(234,88,12,.14);--grid:rgba(28,25,23,.05);--shadow:0 1px 2px rgba(28,25,23,.04),0 14px 34px -18px rgba(28,25,23,.22)}
html[data-theme="dark"]{--bg:#0a0f0d;--ink:#f2efe9;--muted:#a3a89f;--faint:#6b7168;--card:rgba(255,255,255,.045);--card-solid:#141a16;--line:rgba(255,255,255,.09);--acc:#fb923c;--acc2:#facc15;--green:#4ade80;--glow:rgba(251,146,60,.16);--grid:rgba(255,255,255,.035);--shadow:0 16px 40px -18px rgba(0,0,0,.75)}
#themeBtn{position:fixed;top:14px;right:62px;z-index:10;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:8px 15px;font-size:13.5px;cursor:pointer;backdrop-filter:blur(10px);box-shadow:var(--shadow)}
#themeBtn:hover{border-color:var(--acc);color:var(--acc)}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--ink);overflow-x:hidden}
.bg{position:fixed;inset:0;z-index:-1;background:
 linear-gradient(var(--grid) 1px,transparent 1px),
 linear-gradient(90deg,var(--grid) 1px,transparent 1px);
 background-size:46px 46px;
 -webkit-mask-image:radial-gradient(ellipse 95% 62% at 50% 0%,#000 25%,transparent 78%);
         mask-image:radial-gradient(ellipse 95% 62% at 50% 0%,#000 25%,transparent 78%)}
.aurora{position:fixed;z-index:-2;border-radius:50%;filter:blur(100px);pointer-events:none}
.aurora.a{width:60vmax;height:60vmax;top:-36vmax;left:50%;transform:translateX(-50%);
 background:radial-gradient(circle,rgba(245,158,11,.42),transparent 65%);animation:breathe 10s ease-in-out infinite alternate}
.aurora.b{width:44vmax;height:44vmax;top:4vmax;right:-20vmax;
 background:radial-gradient(circle,rgba(22,163,74,.30),transparent 65%);animation:breathe 13s ease-in-out infinite alternate-reverse}
@keyframes breathe{from{opacity:.6;scale:1}to{opacity:1;scale:1.1}}
.wrap{max-width:920px;margin:0 auto;padding:74px 20px 56px;text-align:center}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;letter-spacing:.16em;color:var(--muted);
 border:1px solid var(--line);border-radius:999px;padding:6px 15px;background:var(--card);backdrop-filter:blur(8px)}
.dot{width:7px;height:7px;border-radius:50%;background:var(--green);animation:pulse 2.4s infinite}
@keyframes pulse{70%{box-shadow:0 0 0 7px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
h1{font-size:clamp(42px,8vw,66px);line-height:1.1;margin:26px 0 0;letter-spacing:-.015em}
h1 .line{display:block;overflow:hidden}
h1 .line>span{display:inline-block;transform:translateY(110%);animation:rise .95s cubic-bezier(.22,1,.36,1) forwards}
h1 .line:nth-child(2)>span{animation-delay:.15s}
@keyframes rise{to{transform:translateY(0)}}
.shiny{background:linear-gradient(110deg,var(--acc) 25%,#fbbf24 45%,var(--acc2) 60%,var(--acc) 80%);
 background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;
 animation:shine 5.5s linear infinite}
@keyframes shine{to{background-position:-220% 0}}
.grow{color:var(--muted);margin:20px auto 0;font-size:15.5px;line-height:1.9;max-width:620px}
.stats{display:flex;justify-content:center;gap:44px;flex-wrap:wrap;margin:36px 0 6px}
.stat b{font-size:32px;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.stat b i{font-style:normal;color:var(--acc);font-size:17px}
.stat span{display:block;color:var(--faint);font-size:12.5px;margin-top:3px;letter-spacing:.08em}
.latest{color:var(--faint);margin:20px 0 38px;font-size:13.5px;line-height:1.8}
.latest a{color:var(--acc);text-decoration:none}.latest a:hover{text-decoration:underline}
.bento{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;text-align:left}
@media(max-width:760px){.bento{grid-template-columns:1fr 1fr}}
@media(max-width:520px){.bento{grid-template-columns:1fr}.wrap{padding-top:52px}.stats{gap:28px}}
a.card{position:relative;display:block;background:var(--card);border:1px solid var(--line);border-radius:18px;
 padding:22px;text-decoration:none;color:var(--ink);backdrop-filter:blur(12px);overflow:hidden;box-shadow:var(--shadow);
 opacity:0;translate:0 20px;transition:opacity .7s ease,translate .7s cubic-bezier(.22,1,.36,1),border-color .25s}
a.card.in{opacity:1;translate:0 0}
a.card::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .3s;
 background:radial-gradient(360px circle at var(--mx,50%) var(--my,50%),var(--glow),transparent 65%)}
a.card:hover{border-color:color-mix(in srgb,var(--acc) 50%,var(--line))}
a.card:hover::before{opacity:1}
a.card .ico{font-size:24px}
a.card b{display:block;font-size:19px;margin:13px 0 6px}
a.card span{display:block;color:var(--muted);font-size:14px;line-height:1.7}
a.card .go{position:absolute;top:20px;right:20px;color:var(--faint);transition:transform .25s,color .25s}
a.card:hover .go{transform:translate(3px,-3px);color:var(--acc)}
.span2{grid-column:span 2}
.span4{grid-column:span 4}
@media(max-width:760px){.span4{grid-column:span 2}}
@media(max-width:520px){.span2,.span4{grid-column:span 1}}
@property --ang{syntax:"<angle>";initial-value:0deg;inherits:false}
a.card.beam{border-color:transparent;background:
 linear-gradient(var(--card-solid),var(--card-solid)) padding-box,
 conic-gradient(from var(--ang),transparent 0 70%,var(--acc2) 83%,var(--acc) 92%,transparent 100%) border-box;
 animation:beamspin 5.5s linear infinite}
@keyframes beamspin{to{--ang:360deg}}
.tag{display:inline-block;font-size:11.5px;color:var(--acc);border:1px solid color-mix(in srgb,var(--acc) 42%,transparent);
 border-radius:999px;padding:2px 9px;margin-left:8px;vertical-align:2px}
.eq{display:flex;align-items:flex-end;gap:3.5px;height:26px;margin-top:16px}
.eq i{width:4px;border-radius:2px;background:linear-gradient(var(--acc2),var(--acc));
 transform-origin:bottom;animation:eq 1.1s ease-in-out infinite}
.eq i:nth-child(1){height:40%}.eq i:nth-child(2){height:85%;animation-delay:.15s}
.eq i:nth-child(3){height:60%;animation-delay:.3s}.eq i:nth-child(4){height:100%;animation-delay:.45s}
.eq i:nth-child(5){height:55%;animation-delay:.6s}.eq i:nth-child(6){height:80%;animation-delay:.75s}
.eq i:nth-child(7){height:38%;animation-delay:.9s}
@keyframes eq{50%{transform:scaleY(.35)}}
footer{margin-top:42px;color:var(--faint);font-size:13px;line-height:1.8;text-align:left}
footer .proto{border:1px dashed var(--line);border-radius:10px;padding:10px 14px}
@media (prefers-reduced-motion:reduce){
 *,*::before,*::after{animation:none!important;transition:none!important}
 h1 .line>span{transform:none}a.card{opacity:1;translate:0 0}}

/* Lucide 图标（ISC，内联 SVG 零依赖，2027-01-02 Frank 批准上门户；Lenis 不上） */
a.card .ico{display:inline-flex;width:44px;height:44px;align-items:center;justify-content:center;
 border:1px solid var(--line);border-radius:13px;background:var(--card-solid);color:var(--acc);
 transition:transform .3s cubic-bezier(.22,1,.36,1),border-color .3s}
a.card:hover .ico{transform:translateY(-2px) rotate(-4deg);border-color:color-mix(in srgb,var(--acc) 45%,var(--line))}
.lucide{width:23px;height:23px}
.lucide.sm{width:15px;height:15px;vertical-align:-2.5px}
a.card .go .lucide{width:18px;height:18px}
#themeBtn{display:inline-flex;align-items:center;gap:6px}
/* span 块级误伤修复：统计数字/单位、卡片标签、技能数同行 */
.stat b span{display:inline;font-size:inherit;color:inherit;letter-spacing:inherit}
#skillCardCount{display:inline}
a.card .tag{display:inline-block}
a.card b span:not(.tag){display:inline}
</style></head><body>
<button id="themeBtn" title="切换深色 / 浅色"><svg xmlns="http://www.w3.org/2000/svg" class="lucide sm" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /> </svg> 深色</button>
<div class="aurora a"></div><div class="aurora b"></div><div class="bg"></div>
<div class="wrap">
  <span class="eyebrow"><span class="dot"></span><span data-i18n="portal.eyebrow">XW LAB · 每日自动更新中</span></span>
  <h1>
    <span class="line"><span data-i18n="portal.h1a">熊窝实验室</span></span>
    <span class="line"><span><span data-i18n="portal.h1b">在熊窝里折腾 </span><span class="shiny" data-i18n="portal.h1c">AI 与未来</span></span></span>
  </h1>
  <p class="grow" data-i18n="portal.grow">一套会自己长大的系统：资讯站每天早上筛一遍全网，播客跟着日报出新一期，优惠情报逐条核对官网——每多一个技能，熊窝能自己干的活就多一件。</p>

  <div class="stats">
    <div class="stat"><b><span id="stat-skills" data-count="58">0</span><i data-i18n="portal.unit.skills"> 个</i></b><span data-i18n="portal.stat.skills">AI 技能</span></div>
    <div class="stat"><b><span id="stat-episodes" data-count="27">0</span><i data-i18n="portal.unit.episodes"> 期</i></b><span data-i18n="portal.stat.episodes">熊窝说播客</span></div>
    <div class="stat"><b><span id="stat-deals" data-count="65">0</span><i data-i18n="portal.unit.deals"> 条</i></b><span data-i18n="portal.stat.deals">优惠情报在册</span></div>
    <div class="stat"><b><span id="stat-news" data-count="339">0</span><i data-i18n="portal.unit.news"> 条</i></b><span data-i18n="portal.stat.news">近两周资讯</span></div>
  </div>

  <p class="latest" id="latest">最近更新加载中…</p>

  <div class="bento">
    <a class="card span2 beam" href="/news/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M15 18h-5" /> <path d="M18 14h-8" /> <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2" /> <rect width="8" height="4" x="10" y="6" rx="1" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b><span data-i18n="portal.card.news">XW News 资讯站</span><span class="tag" data-i18n="portal.card.news.tag">每日 08:20 更新</span></b>
      <span data-i18n="portal.card.news.desc">AI、科技，每天替你筛一遍 — 每日日报 + 实时快讯，多源筛选、原创解读与熊窝点评。</span>
    </a>
    <a class="card span2" href="/podcast/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M12 19v3" /> <path d="M19 10v2a7 7 0 0 1-14 0v-2" /> <rect x="9" y="2" width="6" height="13" rx="3" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b data-i18n="portal.card.podcast">熊窝说 · 播客</b>
      <span data-i18n="portal.card.podcast.desc">每天约四分钟，大熊和小窝聊透当天的 AI、科技日报。</span>
      <span class="eq"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
    </a>
    <a class="card" href="/ai-deals/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M12 7v14" /> <path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8" /> <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5" /> <rect x="3" y="7" width="18" height="4" rx="1" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b data-i18n="portal.card.deals">AI 优惠情报站</b>
      <span data-i18n="portal.card.deals.desc">免费额度、限时活动与学生优惠，每天核对官网。</span>
    </a>
    <a class="card" href="/skills/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b data-i18n="portal.card.skills">熊窝技能库</b>
      <span><span id="skillCardCount">58</span><span data-i18n="portal.card.skills.desc"> 个技能：内容、研究、投研、工程与核验。</span></span>
    </a>
    <a class="card" href="/invest/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="m14 13-8.381 8.38a1 1 0 0 1-3.001-3L11 9.999" /> <path d="M15.973 4.027A13 13 0 0 0 5.902 2.373c-1.398.342-1.092 2.158.277 2.601a19.9 19.9 0 0 1 5.822 3.024" /> <path d="M16.001 11.999a19.9 19.9 0 0 1 3.024 5.824c.444 1.369 2.26 1.676 2.603.278A13 13 0 0 0 20 8.069" /> <path d="M18.352 3.352a1.205 1.205 0 0 0-1.704 0l-5.296 5.296a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l5.296-5.296a1.205 1.205 0 0 0 0-1.704z" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b data-i18n="portal.card.invest">股市挖掘机</b>
      <span data-i18n="portal.card.invest.desc">XW Invest：主题、深挖与公开研究报告。</span>
    </a>
    <a class="card" href="https://pool.xwlab.win/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M16 7h6v6" /> <path d="m22 7-8.5 8.5-5-5L2 17" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b data-i18n="portal.card.pool">股票池</b>
      <span data-i18n="portal.card.pool.desc">ai-stock-pool 自托管，自动发现与快照。</span>
    </a>
    <a class="card span2" href="/tools/ai-cost-calculator/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <rect width="16" height="20" x="4" y="2" rx="2" /> <line x1="8" x2="16" y1="6" y2="6" /> <line x1="16" x2="16" y1="14" y2="18" /> <path d="M16 10h.01" /> <path d="M12 10h.01" /> <path d="M8 10h.01" /> <path d="M12 14h.01" /> <path d="M8 14h.01" /> <path d="M12 18h.01" /> <path d="M8 18h.01" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b><span data-i18n="portal.card.calc">订阅 vs. API 回本计算器</span><span class="tag" data-i18n="portal.tag.tool">小工具</span></b>
      <span data-i18n="portal.card.calc.desc">买 $20/$100 会员还是直连 API？按用量、上下文与缓存命中率，10 秒算出回本临界点。</span>
    </a>
    <a class="card span2" href="/tools/agent-rules-builder/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b><span data-i18n="portal.card.rules">Agent 规则文件拼装器</span><span class="tag" data-i18n="portal.tag.tool">小工具</span></b>
      <span data-i18n="portal.card.rules.desc">勾选积木，本地生成 AGENTS.md / CLAUDE.md / Cursor 规则包，零 LLM、即下即用。</span>
    </a>
    <a class="card span4" href="/tools/skill-scanner/">
      <span class="ico"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /> <path d="m9 12 2 2 4-4" /> </svg></span><span class="go"><svg xmlns="http://www.w3.org/2000/svg" class="lucide" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M7 7h10v10" /> <path d="M7 17 17 7" /> </svg></span>
      <b><span data-i18n="portal.card.scanner">Skill / MCP 静态安全体检器</span><span class="tag" data-i18n="portal.tag.tool">小工具</span></b>
      <span data-i18n="portal.card.scanner.desc">装陌生 Skill / MCP 前先扫一遍：24 条规则本地排查凭证窃取、隐藏注入与越权配置，内容绝不上传。</span>
    </a>
  </div>
</div>
<script>
const themeBtn=document.getElementById('themeBtn');
function effTheme(){return document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
function paintBtn(){const TL={zh:['浅色','深色'],'zh-tw':['淺色','深色'],en:['Light','Dark'],ja:['ライト','ダーク']}[window.__XW_LANG__||'zh'];themeBtn.innerHTML=effTheme()==='dark'?'<svg xmlns="http://www.w3.org/2000/svg" class="lucide sm" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <circle cx="12" cy="12" r="4" /> <path d="M12 2v2" /> <path d="M12 20v2" /> <path d="m4.93 4.93 1.41 1.41" /> <path d="m17.66 17.66 1.41 1.41" /> <path d="M2 12h2" /> <path d="M20 12h2" /> <path d="m6.34 17.66-1.41 1.41" /> <path d="m19.07 4.93-1.41 1.41" /> </svg>'+' 浅色':'<svg xmlns="http://www.w3.org/2000/svg" class="lucide sm" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" > <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /> </svg>'+' 深色'}
paintBtn();
themeBtn.onclick=()=>{const next=effTheme()==='dark'?'light':'dark';document.documentElement.dataset.theme=next;try{localStorage.setItem('xw-theme',next)}catch(e){}paintBtn()};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
function countUp(el,target){
  if(reduced){el.textContent=target;return}
  const t0=performance.now(),dur=1300;
  (function tick(t){const p=Math.min((t-t0)/dur,1),e=1-Math.pow(1-p,3);
    el.textContent=Math.round(target*e);if(p<1)requestAnimationFrame(tick)})(t0);
}
const statEls={};
document.querySelectorAll('[data-count]').forEach(el=>{statEls[el.id.replace('stat-','')]=el});
// 数字自动取值（失败保留页面上的兜底值），取到后再计数
(async()=>{
  const jobs=[
    fetch('/news/data.json').then(r=>r.json()).then(d=>{
      if(d.stats&&d.stats.total)statEls.news.dataset.count=d.stats.total;
      return d;
    }).catch(()=>null),
    fetch('/podcast/episodes.json').then(r=>r.json()).then(e=>{
      if(Array.isArray(e)&&e.length)statEls.episodes.dataset.count=e.length;
      return e;
    }).catch(()=>null),
    fetch('/ai-deals/data.json').then(r=>r.json()).then(a=>{
      if(a.deals&&a.deals.length)statEls.deals.dataset.count=a.deals.length;
    }).catch(()=>null),
    fetch('/skills/').then(r=>r.text()).then(t=>{
      const n=(t.match(/class="skill"/g)||[]).length;
      if(n){statEls.skills.dataset.count=n;
        const c=document.getElementById('skillCardCount');if(c)c.textContent=n;}
    }).catch(()=>null)
  ];
  const [news,eps]=await Promise.all(jobs);
  Object.values(statEls).forEach(el=>countUp(el,+el.dataset.count));
  const el=document.getElementById('latest'),parts=[];
  const L=window.__XW_LANG__||'zh', pre=L==='zh'?'':'/'+L;
  const T={zh:['今日日报','最新播客','最近更新：','资讯站与播客每日自动更新中'],
    'zh-tw':['今日日報','最新 Podcast','最近更新：','資訊站與 Podcast 每日自動更新中'],
    en:["Today's briefing",'Latest episode','Latest: ','News and podcast update daily'],
    ja:['本日の日報','最新エピソード','最新の更新：','ニュースとポッドキャストは毎日更新']}[L];
  let dailyTitle=news&&news.daily&&news.daily.title, epTitle=Array.isArray(eps)&&eps.length&&eps[0].title;
  if(L!=='zh'){
    try{const ln=await (await fetch('/news/data.'+L+'.json')).json(); if(ln.daily&&ln.daily.title)dailyTitle=ln.daily.title;}catch(e){}
    try{const meta=await (await fetch('/podcast/episodes.meta.'+L+'.json')).json();
      if(eps&&eps[0]&&meta[eps[0].date])epTitle=meta[eps[0].date].title;}catch(e){}
  }
  if(dailyTitle)parts.push(T[0]+' <a href="'+pre+'/news/">'+dailyTitle+'</a>');
  if(epTitle)parts.push(T[1]+' <a href="'+pre+'/podcast/">'+epTitle+'</a>');
  el.innerHTML=parts.length?(T[2]+parts.join(' · ')):T[3];
})();
const cards=[...document.querySelectorAll('a.card')];
if(reduced){cards.forEach(c=>c.classList.add('in'))}
else{
  const io=new IntersectionObserver(es=>es.forEach(e=>{
    if(e.isIntersecting){e.target.style.transitionDelay=(cards.indexOf(e.target)%4)*90+'ms';
      e.target.classList.add('in');io.unobserve(e.target)}
  }),{threshold:.12});
  cards.forEach(c=>io.observe(c));
}
if(fine&&!reduced)cards.forEach(c=>{
  c.addEventListener('pointermove',e=>{
    const r=c.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    c.style.setProperty('--mx',x+'px');c.style.setProperty('--my',y+'px');
    const rx=((y/r.height)-.5)*-3.5,ry=((x/r.width)-.5)*4.5;
    c.style.transform='perspective(900px) rotateX('+rx+'deg) rotateY('+ry+'deg) translateY(-2px)';
  });
  c.addEventListener('pointerleave',()=>{c.style.transform=''});
});
</script>
<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "90bfe97530044c6a8ab09a200c62e9f0"}'></script><!-- End Cloudflare Web Analytics -->
</body></html>`;

// ===== SEO_SSR：详情页服务端渲染 + 动态 sitemap + IndexNow =====
// 背景（2027-01-02 Frank 转 Gemini 建议）：栏目页是 JS 拉 JSON 渲染，
// 爬虫只看到空壳、内页零收录。详情页在 Worker 里读同一份 JSON 直接出正文 HTML，
// 数据每日更新自动跟随，无需静态生成与额外推送。
const INDEXNOW_KEY = "e85b823108918f4954a5db3a7ef0222c";
const escH = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const reqLang = (request) => request.headers.get("x-xw-lang") || "zh";
const LANG_TAG = { zh: "zh-CN", "zh-tw": "zh-Hant", en: "en", ja: "ja" };
async function assetJson(request, env, path) {
  const u = new URL(request.url); u.pathname = path; u.search = "";
  const r = await env.ASSETS.fetch(new Request(u.toString(), { method: "GET" }));
  if (!r.ok) return null;
  try { return await r.json(); } catch { return null; }
}
function dealSlug(title) {
  let h = 5381; const t = String(title || "");
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) >>> 0;
  const words = (t.toLowerCase().match(/[a-z0-9]+/g) || []).slice(0, 3).join("-");
  return (words ? words + "-" : "deal-") + h.toString(16).padStart(8, "0");
}
function seoPage({ title, desc, canonical, jsonld, body, noindex }) {
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escH(title)}</title>
<meta name="description" content="${escH(desc)}">${noindex ? '<meta name="robots" content="noindex, nofollow">' : ""}
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article"><meta property="og:site_name" content="熊窝实验室">
<meta property="og:title" content="${escH(title)}"><meta property="og:description" content="${escH(desc)}">
<meta property="og:url" content="${canonical}">
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
<style>body{margin:0;background:#faf8f4;color:#1c1917;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.75}
.wrap{max-width:760px;margin:0 auto;padding:44px 20px 64px}
a{color:#c2410c;text-decoration:none}a:hover{text-decoration:underline;text-underline-offset:3px}
.back{font-size:14px}h1{font-size:28px;line-height:1.4;margin:18px 0 8px}h2{font-size:19px;margin:28px 0 6px}
.meta{color:#78716c;font-size:13.5px}.card{background:#fff;border:1px solid #e7e2da;border-radius:12px;padding:16px 20px;margin:14px 0}
.take{border-left:3px solid #0e7490;background:#f0f9fb;padding:9px 13px;border-radius:0 8px 8px 0;font-size:14.5px}
.foot{color:#a8a29e;font-size:13px;margin-top:36px;border-top:1px dashed #e7e2da;padding-top:14px}
audio{width:100%;margin:12px 0}.tr{white-space:pre-wrap;font-size:15px}
@media(prefers-color-scheme:dark){body{background:#16130f;color:#ece7e0}.card{background:#201c17;border-color:#37312a}.take{background:#12262c}.meta{color:#a39a8f}}</style>
</head><body><div class="wrap">${body}
<div class="foot">熊窝实验室 XW Lab · <a href="/">首页</a> · <a href="/news/">XW News 日报</a> · <a href="/podcast/">熊窝说播客</a> · <a href="/ai-deals/">AI 优惠情报站</a> · <a href="/skills/">技能库</a><br>引用请注明来源「熊窝实验室 (xwlab.win)」及页面标注日期。</div>
</div></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=1800" } });
}
const notFound = () => new Response("Not Found", { status: 404 });

async function seoNewsDay(request, env, date) {
  const lang = reqLang(request);
  const d = (lang !== "zh" && await assetJson(request, env, `/data.${lang}.json`))
    || await assetJson(request, env, "/data.json");
  if (!d) return notFound();
  const arch = (d.archive || []).find((a) => a.date === date);
  const isToday = d.date === date;
  const byId = {}; (d.items || []).forEach((i) => { byId[i.id] = i; });
  const items = isToday
    ? (d.daily.items || []).map((x) => ({ ...(byId[x.id] || {}), ...x, summary: (byId[x.id] || {}).summary, points: (byId[x.id] || {}).points, take: (byId[x.id] || {}).take, url: (byId[x.id] || {}).url, source: (byId[x.id] || {}).source }))
    : (d.items || []).filter((i) => (i.published || "").startsWith(date));
  if (!items.length && !arch) return notFound();
  const title = isToday ? d.daily.title : (arch ? arch.title : date + " XW News 快讯");
  const intro = isToday ? (d.daily.intro || "") : "";
  const cards = items.map((it, i) => `<div class="card"><h2>${i + 1}. ${escH(it.title)}</h2>
<p class="meta">${escH(it.source || it.domain || "")}${it.category ? " · " + escH(it.category) : ""}</p>
${it.summary ? `<p>${escH(it.summary)}</p>` : ""}
${(it.points || []).length ? "<ul>" + it.points.map((p) => `<li>${escH(p)}</li>`).join("") + "</ul>" : ""}
${it.take ? `<p class="take"><b>熊窝解读</b>：${escH(it.take)}</p>` : ""}
${it.comment ? `<p>${escH(it.comment)}</p>` : ""}
${it.url ? `<p><a href="${escH(it.url)}" rel="noopener">原文链接 →</a></p>` : ""}</div>`).join("");
  return seoPage({
    title: `${title} · XW News ${date}`,
    desc: (intro || items.map((i) => i.title).join("；")).slice(0, 150),
    canonical: `https://xwlab.win/news/${date}/`,
    jsonld: { "@context": "https://schema.org", "@type": "NewsArticle", headline: title,
      datePublished: date, dateModified: d.date, inLanguage: LANG_TAG[lang] || "zh-CN",
      author: { "@type": "Organization", name: "熊窝实验室", url: "https://xwlab.win/" },
      publisher: { "@type": "Organization", name: "熊窝实验室" },
      mainEntityOfPage: `https://xwlab.win/news/${date}/` },
    body: `<a class="back" href="/news/">← XW News</a><h1>${escH(title)}</h1>
<p class="meta">${date} · XW News 日报${isToday ? "" : "（往期）"} · 共 ${items.length} 条 · <a href="/podcast/ep/${date}/">听这一期播客 →</a></p>
${intro ? `<p>${escH(intro)}</p>` : ""}${cards}`,
  });
}

async function seoEpisode(request, env, date) {
  const lang = reqLang(request);
  const eps = await assetJson(request, env, "/podcast/episodes.json");
  const found = (eps || []).find((e) => e.date === date);
  if (!found) return notFound();
  const ep = { ...found };
  if (lang !== "zh") {
    const meta = await assetJson(request, env, `/podcast/episodes.meta.${lang}.json`);
    if (meta && meta[date]) { ep.title = meta[date].title || ep.title; ep.desc = meta[date].desc || ep.desc; }
  }
  return seoPage({
    title: `${ep.title} · 熊窝说播客`,
    desc: (ep.desc || "").slice(0, 150),
    canonical: `https://xwlab.win/podcast/ep/${date}/`,
    jsonld: { "@context": "https://schema.org", "@type": "PodcastEpisode", name: ep.title,
      description: ep.desc || "", datePublished: date, inLanguage: LANG_TAG[lang] || "zh-CN",
      partOfSeries: { "@type": "PodcastSeries", name: "熊窝说", url: "https://xwlab.win/podcast/" },
      associatedMedia: { "@type": "AudioObject", contentUrl: "https://xwlab.win" + ep.audio, encodingFormat: "audio/mpeg", inLanguage: "zh-CN" } },
    body: `<a class="back" href="/podcast/">← 熊窝说 · 播客</a><h1>${escH(ep.title)}</h1>
<p class="meta">${date} · 时长 ${escH(ep.duration || "")} · <a href="/news/${date}/">看当天的日报 →</a></p>
<p>${escH(ep.desc || "")}</p>
<audio controls preload="metadata" src="${escH(ep.audio)}"></audio>
<p>${ep.srt ? `<a href="${escH(ep.srt)}" download>⬇ SRT 字幕</a> · ` : ""}<a href="${escH(ep.audio)}" download>⬇ 音频</a> · <a href="/podcast/feed.xml">RSS 订阅</a></p>
<h2>完整文字稿</h2><div class="card tr" lang="zh-CN">${escH(ep.transcript || "")}</div>`,
  });
}

async function seoDeal(request, env, slug) {
  const lang = reqLang(request);
  const a = await assetJson(request, env, "/ai-deals/data.json");
  const idx = (a?.deals || []).findIndex((x) => dealSlug(x.title) === slug);
  if (idx < 0) return notFound();
  let deal = a.deals[idx];
  if (lang !== "zh") {
    const la = await assetJson(request, env, `/ai-deals/data.${lang}.json`);
    if (la?.deals?.[idx]) deal = { ...deal, ...la.deals[idx], desc: deal.desc };
  }
  return seoPage({
    title: `${deal.title} · AI 优惠情报站`,
    desc: (deal.desc || "").slice(0, 150),
    canonical: `https://xwlab.win/ai-deals/d/${slug}/`,
    jsonld: { "@context": "https://schema.org", "@type": "Offer", name: deal.title,
      description: deal.desc || "", url: `https://xwlab.win/ai-deals/d/${slug}/`,
      inLanguage: LANG_TAG[lang] || "zh-CN",
      seller: { "@type": "Organization", name: "熊窝实验室" } },
    body: `<a class="back" href="/ai-deals/">← AI 优惠情报站</a><h1>${escH(deal.title)}</h1>
<p class="meta">最后核验于 ${escH(deal.verified_at || a.updated || "")} · 标签：${escH((deal.tags || []).join("、"))}</p>
${deal.benefit_headline ? `<p><b>${escH(deal.benefit_headline)}</b></p>` : ""}
${deal.gotcha_warning ? `<p class="take">⚠️ ${escH(deal.gotcha_warning)}</p>` : ""}
<div class="card"><p>${escH(deal.desc || "")}</p></div>
${deal.official_url ? `<p><a href="${escH(deal.official_url)}" rel="noopener">直达官网 →</a></p>` : ""}
<p>优惠条件与有效期以商家官网为准，领取前请在官网复核。本条由熊窝实验室逐条核对官网后收录，失效请回<a href="/ai-deals/">情报站</a>回报。</p>`,
  });
}

async function seoSitemap(request, env) {
  const [news, eps, deals] = await Promise.all([
    assetJson(request, env, "/data.json"),
    assetJson(request, env, "/podcast/episodes.json"),
    assetJson(request, env, "/ai-deals/data.json"),
  ]);
  const urls = [["/", null], ["/news/", news?.date], ["/podcast/", eps?.[0]?.date],
    ["/ai-deals/", deals?.updated], ["/invest/", null], ["/skills/", null], ["/tools/ai-cost-calculator/", null], ["/tools/agent-rules-builder/", null], ["/tools/skill-scanner/", null], ["/llms.txt", news?.date]];
  const dates = new Set((news?.archive || []).map((a) => a.date));
  (news?.items || []).forEach((i) => { const d = (i.published || "").slice(0, 10); if (d) dates.add(d); });
  dates.forEach((d) => urls.push([`/news/${d}/`, d]));
  (eps || []).forEach((e) => urls.push([`/podcast/ep/${e.date}/`, e.date]));
  (deals?.deals || []).forEach((x) => urls.push([`/ai-deals/d/${dealSlug(x.title)}/`, deals.updated]));
  const LANGS = [["zh-Hans", ""], ["zh-Hant", "/zh-tw"], ["en", "/en"], ["ja", "/ja"]];
  const alt = (u) => LANGS.map(([h, pre]) =>
    `<xhtml:link rel="alternate" hreflang="${h}" href="https://xwlab.win${pre}${u}"/>`).join("")
    + `<xhtml:link rel="alternate" hreflang="x-default" href="https://xwlab.win/en${u}"/>`;
  const nodes = [];
  for (const [u, lm] of urls) {
    if (u.endsWith(".txt")) { nodes.push(`<url><loc>https://xwlab.win${u}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}</url>`); continue; }
    for (const [, pre] of LANGS)
      nodes.push(`<url><loc>https://xwlab.win${pre}${u}</loc>${alt(u)}${lm ? `<lastmod>${lm}</lastmod>` : ""}</url>`);
  }
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
    + nodes.join("\n") + "\n</urlset>\n";
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800" } });
}

// ===== INVITE_POOL：可复用热点邀请码互助池（2027-01-02 规格落地）=====
// 配置驱动：新增池子只往 POOLS 里加一段（等价规格 config/pools.json，
// 放 worker 内避免多一次资产读取；改配置=改这一处+推送）。
// 存储：Cloudflare D1（binding DB）+ KV（binding POOL_KV），wrangler.toml 绑定后生效；
// 未绑定时页面/API 返回「配置中」友好状态，不报错、不影响站内其他功能。
// 红线：零登录、不存明文 IP（SHA-256(IP+salt) 指纹）、无爬虫/刷量逻辑。
const POOLS = {
  "demo-ai-2027": {
    name: "Demo AI 内测邀请码互助池",
    status: "paused",
    tagline: "免登录即领即用，注册拿到新码记得丢回来接力",
    i18n: {
      "zh-tw": { name: "AI 2027 演示邀請碼池", tagline: "免登入即領即用，註冊拿到新碼記得丟回來接力" },
      en: { name: "AI 2027 Demo Invite Pool", tagline: "No login, claim and go — drop a fresh code back after you sign up" },
      ja: { name: "AI 2027 デモ招待コードプール", tagline: "ログイン不要で取得、登録後は新しいコードを戻して次の人へ" },
    },
    code_regex: "^[A-Z0-9]{6,12}$",
    extract_regex: "\\b[A-Z0-9]{6,12}\\b",
    normalize: "uppercase",
    max_claims_per_code: 5,
    auto_exhaust_on_claim: false,
    fresh_window_hours: 2,
    dead_consecutive_threshold: 3,
    turnstile_enabled: false,
    rate_limit: { claim_per_hour: 3, submit_per_hour: 5, idempotent_window_minutes: 10 },
    links: { guide_url: "https://xwlab.win/news/", official_url: "https://xwlab.win/" },
    retention: {
      copy_toast_text: "复制成功！想第一时间收到下一个免卡白嫖内测？来 xwlab.win 订阅情报",
      copy_toast_url: "https://xwlab.win/",
      recommendations: [
        { title: "AI 优惠情报站", desc: "逐条核对官网的免费额度与限时优惠", url: "https://xwlab.win/ai-deals/" },
        { title: "XW News 每日 AI 日报", desc: "每天早上筛选全网 AI 动态", url: "https://xwlab.win/news/" },
      ],
    },
  },
};
const poolJson = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8" } });
// 阶段三：池元数据多语言回落（配置 i18n 或未来 D1 i18n_json 同契约）
function resolvePoolI18n(cfg, lang) {
  let loc = {};
  try { loc = (cfg.i18n && cfg.i18n[lang]) || (cfg.i18n_json ? (JSON.parse(cfg.i18n_json)[lang] || {}) : {}); } catch { loc = {}; }
  return { name: loc.name || cfg.name, tagline: loc.tagline || loc.subtitle || cfg.tagline };
}
function poolNoindex(env, slug) {
  return env.POOL_INDEXABLE !== "true" || (slug && slug.startsWith("demo-"));
}
async function poolFp(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "127.0.0.1";
  const data = new TextEncoder().encode(ip + ":" + (env.IP_HASH_SALT || ""));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const poolReady = (env) => Boolean(env.DB && env.POOL_KV && env.IP_HASH_SALT);
const normCode = (cfg, raw) => {
  let c = String(raw || "").trim();
  if (cfg.normalize === "uppercase") c = c.toUpperCase();
  if (cfg.normalize === "lowercase") c = c.toLowerCase();
  return c;
};

async function poolApi(request, env, slug, action) {
  try { return await poolApiInner(request, env, slug, action); }
  catch (e) { return poolJson({ ok: false, error: "pool_exception", code: "SERVER_ERROR", message: String(e && e.message || e).slice(0, 200) }, 500); }
}
async function poolApiInner(request, env, slug, action) {
  const cfg = POOLS[slug];
  if (!cfg) return poolJson({ ok: false, error: "pool_not_found", code: "POOL_NOT_FOUND", message: "池子不存在或已下线" }, 404);
  if (!poolReady(env)) return poolJson({ ok: false, error: "pool_not_configured", code: "POOL_NOT_CONFIGURED", message: "互助池配置中，稍后再来" }, 503);
  const fp = await poolFp(request, env);
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  if (action === "stats") {
    const cached = await env.POOL_KV.get("stats:" + slug);
    if (cached) return poolJson(JSON.parse(cached));
    const row = await env.DB.prepare(
      `SELECT SUM(CASE WHEN status='active' AND claim_count < ? THEN 1 ELSE 0 END) AS available,
              COALESCE(SUM(claim_count),0) AS total_claims, COUNT(*) AS total_submitted
       FROM codes WHERE pool_slug = ?`).bind(cfg.max_claims_per_code, slug).first();
    const langQ = new URL(request.url).searchParams.get("lang") || "zh";
    const loc = resolvePoolI18n(cfg, langQ);
    const out = { status: cfg.status, name: loc.name, tagline: loc.tagline, available: row?.available || 0,
      total_valid_claims: row?.total_claims || 0, total_submitted: row?.total_submitted || 0 };
    await env.POOL_KV.put("stats:" + slug, JSON.stringify(out), { expirationTtl: 60 });
    return poolJson(out);
  }

  if (request.method !== "POST") return poolJson({ ok: false, error: "method_not_allowed", code: "BAD_REQUEST", message: "参数不对" }, 405);
  if (cfg.status !== "active") return poolJson({ ok: false, error: "pool_" + cfg.status, code: "POOL_PAUSED", message: "这个池子暂时关闭" }, 403);
  let body = {};
  try { body = await request.json(); } catch { /* 空 body 允许（claim） */ }

  if (action === "claim") {
    // 10 分钟幂等：同 IP 返回同一个码，不消耗额度。
    // KV 是最终一致（跨边缘节点传播可达 60s），真机验收实测连领两次未命中，
    // 故 D1 做权威幂等记录、KV 只作缓存层。
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS pool_idemp (
      pool_slug TEXT NOT NULL, fp TEXT NOT NULL, code_id INTEGER NOT NULL,
      code TEXT NOT NULL, bucket TEXT NOT NULL, expires_at TEXT NOT NULL,
      PRIMARY KEY (pool_slug, fp))`).run();
    const idempRow = await env.DB.prepare(
      "SELECT code_id, code, bucket FROM pool_idemp WHERE pool_slug=? AND fp=? AND expires_at > ?")
      .bind(slug, fp, now).first();
    if (idempRow) {
      if (cfg.auto_exhaust_on_claim) return poolJson({ status: "OK", ...idempRow, is_cached: true });
      const row = await env.DB.prepare("SELECT status FROM codes WHERE id = ?").bind(idempRow.code_id).first();
      if (row && row.status === "active") return poolJson({ status: "OK", ...idempRow, is_cached: true });
    }
    const idempKey = `idemp:${slug}:${fp}`;
    const cached = await env.POOL_KV.get(idempKey);
    if (cached) {
      const c = JSON.parse(cached);
      if (cfg.auto_exhaust_on_claim) return poolJson({ status: "OK", ...c, is_cached: true });
      const row = await env.DB.prepare("SELECT status FROM codes WHERE id = ?").bind(c.code_id).first();
      if (row && row.status === "active") return poolJson({ status: "OK", ...c, is_cached: true });
    }
    const rlKey = `rl:claim:${slug}:${fp}`;
    const rl = parseInt((await env.POOL_KV.get(rlKey)) || "0", 10);
    if (rl >= cfg.rate_limit.claim_per_hour)
      return poolJson({ ok: false, error: "rate_limited", code: "RATE_LIMITED", params: { seconds: 3600 }, message: "领得太频繁啦，一小时后再来试试" }, 429);
    // 三桶加权轮询 60/25/15，空桶按 Fresh→Reliable→Backlog 降级
    const buckets = {
      fresh: ["SELECT id, code FROM codes WHERE pool_slug=? AND status='active' AND created_at >= datetime('now','-' || ? || ' hours') AND claim_count < ? ORDER BY claim_count ASC, created_at DESC LIMIT 1",
              [slug, cfg.fresh_window_hours, cfg.max_claims_per_code]],
      reliable: ["SELECT id, code FROM codes WHERE pool_slug=? AND status='active' AND valid_votes > 0 AND consecutive_invalid = 0 AND claim_count < ? ORDER BY (valid_votes - invalid_votes) DESC, COALESCE(last_claimed_at,'1970-01-01') ASC LIMIT 1",
              [slug, cfg.max_claims_per_code]],
      backlog: ["SELECT id, code FROM codes WHERE pool_slug=? AND status='active' AND claim_count < ? ORDER BY COALESCE(last_claimed_at,'1970-01-01') ASC, created_at ASC LIMIT 1",
              [slug, cfg.max_claims_per_code]],
    };
    const r = Math.random();
    const order = r < 0.6 ? ["fresh", "reliable", "backlog"]
      : r < 0.85 ? ["reliable", "fresh", "backlog"] : ["backlog", "fresh", "reliable"];
    let picked = null, bucket = null;
    for (const b of order) {
      const [sql, binds] = buckets[b];
      picked = await env.DB.prepare(sql).bind(...binds).first();
      if (picked) { bucket = b; break; }
    }
    if (!picked) return poolJson({ status: "POOL_EMPTY", code: "POOL_EMPTY", message: "池子暂时被领空了，有新码记得投回来接力" });
    const exhaust = cfg.auto_exhaust_on_claim;
    await env.DB.prepare(
      `UPDATE codes SET claim_count = claim_count + 1, last_claimed_at = ?,
       status = CASE WHEN ? = 1 OR claim_count + 1 >= ? THEN 'exhausted' ELSE status END WHERE id = ?`)
      .bind(now, exhaust ? 1 : 0, cfg.max_claims_per_code, picked.id).run();
    const out = { code_id: picked.id, code: picked.code, bucket };
    const exp = new Date(Date.now() + cfg.rate_limit.idempotent_window_minutes * 60000)
      .toISOString().replace(/\.\d+Z$/, "Z");
    await env.DB.prepare(
      "INSERT OR REPLACE INTO pool_idemp (pool_slug, fp, code_id, code, bucket, expires_at) VALUES (?,?,?,?,?,?)")
      .bind(slug, fp, out.code_id, out.code, out.bucket, exp).run();
    await env.POOL_KV.put(idempKey, JSON.stringify(out),
      { expirationTtl: cfg.rate_limit.idempotent_window_minutes * 60 });
    await env.POOL_KV.put(rlKey, String(rl + 1), { expirationTtl: 3600 });
    await env.POOL_KV.delete("stats:" + slug);
    return poolJson({ status: "OK", ...out, is_cached: false });
  }

  if (action === "submit") {
    const rlKey = `rl:submit:${slug}:${fp}`;
    const rl = parseInt((await env.POOL_KV.get(rlKey)) || "0", 10);
    if (rl >= cfg.rate_limit.submit_per_hour)
      return poolJson({ ok: false, error: "rate_limited", code: "RATE_LIMITED", params: { seconds: 3600 }, message: "投递太频繁啦，一小时后再来" }, 429);
    const code = normCode(cfg, body.code);
    if (!new RegExp(cfg.code_regex).test(code))
      return poolJson({ ok: false, error: "bad_format", code: "INVALID_CODE_FORMAT", message: "这个码的格式对不上，检查一下再投" }, 400);
    const res = await env.DB.prepare(
      "INSERT OR IGNORE INTO codes (pool_slug, code, code_normalized, submitter_hash) VALUES (?,?,?,?)")
      .bind(slug, code, code, fp).run();
    const duplicated = !(res.meta && res.meta.changes > 0);
    if (!duplicated) {
      await env.POOL_KV.put(rlKey, String(rl + 1), { expirationTtl: 3600 });
      await env.POOL_KV.delete("stats:" + slug);
    }
    return poolJson({ ok: true, duplicated, code: duplicated ? "DUPLICATE_CODE" : undefined,
      message: duplicated ? "这个码已经在池子里了，感谢分享！" : "投递成功，谢谢接力！" });
  }

  if (action === "feedback") {
    const codeId = parseInt(body.code_id, 10);
    const type = body.type;
    if (!Number.isInteger(codeId) || codeId <= 0 || !["valid", "invalid"].includes(type))
      return poolJson({ ok: false, error: "bad_request", code: "BAD_REQUEST", message: "参数不对" }, 400);
    const voteKey = `vote:${slug}:${codeId}:${fp}`;
    if (await env.POOL_KV.get(voteKey)) return poolJson({ ok: true, ignored: true, code: "FEEDBACK_RECORDED" });
    if (type === "valid") {
      await env.DB.prepare(
        "UPDATE codes SET valid_votes = valid_votes + 1, consecutive_invalid = 0 WHERE id = ? AND pool_slug = ?")
        .bind(codeId, slug).run();
    } else {
      await env.DB.prepare(
        `UPDATE codes SET invalid_votes = invalid_votes + 1,
         consecutive_invalid = consecutive_invalid + 1,
         status = CASE WHEN consecutive_invalid + 1 >= ?
                        OR (invalid_votes + 1 >= 3 AND invalid_votes + 1 > valid_votes * 2)
                       THEN 'dead' ELSE status END
         WHERE id = ? AND pool_slug = ?`)
        .bind(cfg.dead_consecutive_threshold, codeId, slug).run();
    }
    await env.POOL_KV.put(voteKey, "1", { expirationTtl: 86400 });
    await env.POOL_KV.delete("stats:" + slug);
    return poolJson({ ok: true, ignored: false });
  }
  return poolJson({ ok: false, error: "not_found", code: "BAD_REQUEST", message: "参数不对" }, 404);
}

function poolIndex(request, env) {
  const lang = request.headers.get("x-xw-lang") || "zh";
  const items = Object.entries(POOLS).map(([slug, c]) => {
    const loc = resolvePoolI18n(c, lang);
    return `<div class="card"><h2><a href="/pool/${slug}/">${escH(loc.name)}</a></h2><p>${escH(loc.tagline)}</p><p class="meta" data-i18n="${c.status === "active" ? "pool.active" : "pool.closed"}">${c.status === "active" ? "🟢 进行中" : "⏸ 暂未开放"}</p></div>`;
  }).join("");
  const res = seoPage({ title: "热点邀请码互助池 · 熊窝实验室",
    desc: "免登录邀请码互助池：即领即用，拿到新码丢回来接力。",
    canonical: "https://xwlab.win/pool/",
    jsonld: { "@context": "https://schema.org", "@type": "WebPage", name: "热点邀请码互助池", url: "https://xwlab.win/pool/", inLanguage: lang },
    noindex: poolNoindex(env),
    body: `<a class="back" href="/" data-i18n="pool.back">← 熊窝实验室</a><h1 data-i18n="shell.pool.h1">热点邀请码互助池</h1>${items}` });
  return poolNoindex(env) ? withNoindex(res) : res;
}
function withNoindex(res) {
  const h = new Headers(res.headers);
  h.set("x-robots-tag", "noindex, nofollow");
  return new Response(res.body, { status: res.status, headers: h });
}

function poolPage(request, env, slug) {
  const cfg = POOLS[slug];
  if (!cfg) return notFound();
  const lang = request.headers.get("x-xw-lang") || "zh";
  const loc = resolvePoolI18n(cfg, lang);
  const ready = poolReady(env) && cfg.status === "active";
  const recs = (cfg.retention.recommendations || []).map((r) =>
    `<div class="card"><b><a href="${escH(r.url)}">${escH(r.title)}</a></b><p>${escH(r.desc)}</p></div>`).join("");
  const body = `<a class="back" href="/" data-i18n="pool.back">← 熊窝实验室</a>
<h1>${escH(loc.name)}</h1><p>${escH(loc.tagline)}</p>
<p class="meta" id="stats" data-i18n="${ready ? "pool.loading" : "pool.paused"}">${ready ? "加载中…" : "⏸ 这个池子暂未开放，先收藏本页，开放后免登录即领。"}</p>
<p><a href="${escH(cfg.links.guide_url)}" data-i18n="pool.guide">兑换前先看指南</a> · <a href="${escH(cfg.links.official_url)}" rel="noopener" data-i18n="pool.official">前往官网兑换 →</a></p>
<div class="card"><h2 data-i18n="pool.claim.h">领一个码</h2>
<div id="claimBox"><button id="claimBtn" ${ready ? "" : "disabled"} style="font-size:17px;padding:13px 26px;border:0;border-radius:12px;background:#ea580c;color:#fff;font-weight:700;cursor:pointer" data-i18n="pool.claim.btn">免费领一个码（免登录）</button></div>
<div id="fb" style="display:none;margin-top:12px"><button data-fb="valid" data-i18n="pool.fb.valid">✅ 兑换成功</button> <button data-fb="invalid" data-i18n="pool.fb.invalid">❌ 码已失效</button> <span id="fbMsg" class="meta"></span></div>
<p class="meta" id="toast"></p></div>
<div class="card"><h2 data-i18n="pool.submit.h">接力投递</h2><p class="meta" data-i18n="pool.submit.desc">注册后拿到新码？丢回来帮下一个人。粘贴整段邀请文案也行，会自动提取。</p>
<input id="submitInput" data-i18n-placeholder="pool.submit.ph" placeholder="粘贴邀请码或整段邀请文案" style="width:100%;padding:11px 13px;border:1px solid #e7e2da;border-radius:10px;font-size:15px;box-sizing:border-box">
<button id="submitBtn" ${ready ? "" : "disabled"} style="margin-top:10px;padding:11px 22px;border:0;border-radius:10px;background:#1c1917;color:#fff;font-weight:700;cursor:pointer" data-i18n="pool.submit.btn">放入码池帮下一个人</button>
<p class="meta" id="submitMsg"></p></div>
${recs}
<script>
var SLUG=${JSON.stringify(slug)},EXTRACT=new RegExp(${JSON.stringify(cfg.extract_regex)}),codeId=null;
function api(a,b){return fetch('/api/pools/'+SLUG+'/'+a,{method:b?'POST':'GET',headers:{'content-type':'application/json'},body:b?JSON.stringify(b):undefined}).then(function(r){return r.json()})}
function loadStats(){api('stats').then(function(d){if(d.available!==undefined)document.getElementById('stats').textContent=xwT('pool.stats',{available:d.available,claims:d.total_valid_claims,submitted:d.total_submitted})}).catch(function(){})}
${ready ? "loadStats();" : ""}
document.getElementById('claimBtn').onclick=function(){
 api('claim',{}).then(function(d){
  var box=document.getElementById('claimBox');
  if(d.status==='POOL_EMPTY'||d.code==='POOL_EMPTY'){box.innerHTML='<p>'+xwT('pool.err.POOL_EMPTY')+'</p>';return}
  if(d.status!=='OK'){box.innerHTML='<p>'+(d.code?xwT('pool.err.'+d.code,d.params):(d.message||xwT('pool.err.SERVER_ERROR')))+'</p>';return}
  codeId=d.code_id;
  box.innerHTML='<code class="pool-code notranslate" translate="no" dir="ltr" data-raw-code="'+d.code+'" style="display:block;font-family:ui-monospace,monospace;font-size:30px;font-weight:800;letter-spacing:.06em">'+d.code+'</code><button id="copyBtn" style="margin-top:10px;padding:10px 22px;border:0;border-radius:10px;background:#ea580c;color:#fff;font-weight:700;cursor:pointer">'+xwT('pool.copy')+'</button>';
  document.getElementById('fb').style.display='block';
  document.getElementById('copyBtn').onclick=function(){
   (navigator.clipboard?navigator.clipboard.writeText(document.querySelector('.pool-code').dataset.rawCode):Promise.reject()).then(function(){
    document.getElementById('toast').innerHTML=xwT('pool.copied')+' <a href="'+${JSON.stringify(cfg.retention.copy_toast_url)}+'">'+xwT('pool.copy.go')+'</a>';
   }).catch(function(){document.getElementById('toast').textContent=xwT('pool.copy.manual')});};
  loadStats();
 }).catch(function(){document.getElementById('toast').textContent=xwT('pool.neterr')});};
document.querySelectorAll('[data-fb]').forEach(function(b){b.onclick=function(){
 if(!codeId)return;b.disabled=true;
 api('feedback',{code_id:codeId,type:b.dataset.fb}).then(function(){
  document.getElementById('fbMsg').textContent=xwT('pool.fb.thanks');loadStats();});};});
var inp=document.getElementById('submitInput');
inp.addEventListener('paste',function(){setTimeout(function(){var m=inp.value.match(EXTRACT);if(m&&m[0]!==inp.value.trim()){inp.value=m[0];document.getElementById('submitMsg').textContent=xwT('pool.extracted',{code:m[0]})}},0)});
document.getElementById('submitBtn').onclick=function(){
 var v=inp.value.trim(),m=v.match(EXTRACT);if(m)v=m[0];
 api('submit',{code:v}).then(function(d){
  document.getElementById('submitMsg').textContent=d.code?xwT('pool.err.'+d.code,d.params):(d.ok?xwT('pool.submit.ok'):(d.message||xwT('pool.submit.fail')));
  if(d.ok){inp.value='';loadStats()}}).catch(function(){document.getElementById('submitMsg').textContent=xwT('pool.neterr')});};
</script>`;
  const res = seoPage({ title: loc.name + (lang === "zh" || lang === "zh-tw" ? " · 熊窝实验室" : " · XW Lab"), desc: loc.tagline,
    canonical: `https://xwlab.win/pool/${slug}/`, noindex: poolNoindex(env, slug),
    jsonld: { "@context": "https://schema.org", "@type": "WebPage", name: loc.name, url: `https://xwlab.win/pool/${slug}/`, inLanguage: lang },
    body });
  return poolNoindex(env, slug) ? withNoindex(res) : res;
}
