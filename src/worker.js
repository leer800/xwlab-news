// XW News — xwlab.win 根域名 Worker
// 路由：/ -> 门户导航页；/news 与 /news/* -> 资讯站静态资源；
//       /ai-deals 与 /ai-deals/* -> AI 优惠情报站静态资源（路径即资产路径，不剥前缀）；
//       /podcast 与 /podcast/* -> 播客《熊窝说》页面静态资源（同上）；
//       /skills 与 /skills/* -> 熊窝技能库页静态资源（同上）；其余 404
export default {
  async fetch(request, env) {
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
  },
};


async function subscribe(request, env) {
  const json = (obj, status) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
  if (!env.RESEND_API_KEY) return json({ ok: false, error: "not_configured" }, 503);
  let email = "";
  try { email = String((await request.json()).email || "").trim().toLowerCase(); } catch { return json({ ok: false, error: "bad_request" }, 400); }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ ok: false, error: "invalid_email" }, 400);
  const res = await fetch("https://api.resend.com/contacts", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ email, unsubscribed: false }),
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
<title>熊窝实验室 · XW Lab</title>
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
#themeBtn{position:fixed;top:16px;right:16px;z-index:10;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:8px 15px;font-size:13.5px;cursor:pointer;backdrop-filter:blur(10px);box-shadow:var(--shadow)}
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
@media(max-width:520px){.span2{grid-column:span 1}}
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
</style></head><body>
<button id="themeBtn" title="切换深色 / 浅色">🌙 深色</button>
<div class="aurora a"></div><div class="aurora b"></div><div class="bg"></div>
<div class="wrap">
  <span class="eyebrow"><span class="dot"></span>XW LAB · 每日自动更新中</span>
  <h1>
    <span class="line"><span>熊窝实验室</span></span>
    <span class="line"><span>在熊窝里折腾 <span class="shiny">AI 与未来</span></span></span>
  </h1>
  <p class="grow">一套会自己长大的系统：资讯站每天早上筛一遍全网，播客跟着日报出新一期，优惠情报逐条核对官网——每多一个技能，熊窝能自己干的活就多一件。</p>

  <div class="stats">
    <div class="stat"><b><span id="stat-skills" data-count="58">0</span><i> 个</i></b><span>AI 技能</span></div>
    <div class="stat"><b><span id="stat-episodes" data-count="27">0</span><i> 期</i></b><span>熊窝说播客</span></div>
    <div class="stat"><b><span id="stat-deals" data-count="65">0</span><i> 条</i></b><span>优惠情报在册</span></div>
    <div class="stat"><b><span id="stat-news" data-count="339">0</span><i> 条</i></b><span>近两周资讯</span></div>
  </div>

  <p class="latest" id="latest">最近更新加载中…</p>

  <div class="bento">
    <a class="card span2 beam" href="/news/">
      <span class="ico">📰</span><span class="go">↗</span>
      <b>XW News 资讯站<span class="tag">每日 08:20 更新</span></b>
      <span>AI、科技，每天替你筛一遍 — 每日日报 + 实时快讯，多源筛选、原创解读与熊窝点评。</span>
    </a>
    <a class="card span2" href="/podcast/">
      <span class="ico">🎙️</span><span class="go">↗</span>
      <b>熊窝说 · 播客</b>
      <span>每天约四分钟，大熊和小窝聊透当天的 AI、科技日报。</span>
      <span class="eq"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
    </a>
    <a class="card" href="/ai-deals/">
      <span class="ico">🎁</span><span class="go">↗</span>
      <b>AI 优惠情报站</b>
      <span>免费额度、限时活动与学生优惠，每天核对官网。</span>
    </a>
    <a class="card" href="/skills/">
      <span class="ico">🧰</span><span class="go">↗</span>
      <b>熊窝技能库</b>
      <span><span id="skillCardCount">58</span> 个技能：内容、研究、投研、工程与核验。</span>
    </a>
    <a class="card" href="/invest/">
      <span class="ico">⛏️</span><span class="go">↗</span>
      <b>股市挖掘机</b>
      <span>XW Invest：主题、深挖与公开研究报告。</span>
    </a>
    <a class="card" href="https://pool.xwlab.win/">
      <span class="ico">📈</span><span class="go">↗</span>
      <b>股票池</b>
      <span>ai-stock-pool 自托管，自动发现与快照。</span>
    </a>
  </div>
</div>
<script>
const themeBtn=document.getElementById('themeBtn');
function effTheme(){return document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}
function paintBtn(){themeBtn.textContent=effTheme()==='dark'?'☀️ 浅色':'🌙 深色'}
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
  if(news&&news.daily&&news.daily.title)
    parts.push('今日日报 <a href="/news/">《'+news.daily.title+'》</a>');
  if(Array.isArray(eps)&&eps.length&&eps[0].title)
    parts.push('最新播客 <a href="/podcast/">'+eps[0].title+'</a>');
  el.innerHTML=parts.length?('最近更新：'+parts.join(' · ')):'资讯站与播客每日自动更新中';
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
function seoPage({ title, desc, canonical, jsonld, body }) {
  const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escH(title)}</title>
<meta name="description" content="${escH(desc)}">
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
  const d = await assetJson(request, env, "/data.json");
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
      datePublished: date, dateModified: d.date, inLanguage: "zh-CN",
      author: { "@type": "Organization", name: "熊窝实验室", url: "https://xwlab.win/" },
      publisher: { "@type": "Organization", name: "熊窝实验室" },
      mainEntityOfPage: `https://xwlab.win/news/${date}/` },
    body: `<a class="back" href="/news/">← XW News</a><h1>${escH(title)}</h1>
<p class="meta">${date} · XW News 日报${isToday ? "" : "（往期）"} · 共 ${items.length} 条 · <a href="/podcast/ep/${date}/">听这一期播客 →</a></p>
${intro ? `<p>${escH(intro)}</p>` : ""}${cards}`,
  });
}

async function seoEpisode(request, env, date) {
  const eps = await assetJson(request, env, "/podcast/episodes.json");
  const ep = (eps || []).find((e) => e.date === date);
  if (!ep) return notFound();
  return seoPage({
    title: `${ep.title} · 熊窝说播客`,
    desc: (ep.desc || "").slice(0, 150),
    canonical: `https://xwlab.win/podcast/ep/${date}/`,
    jsonld: { "@context": "https://schema.org", "@type": "PodcastEpisode", name: ep.title,
      description: ep.desc || "", datePublished: date, inLanguage: "zh-CN",
      partOfSeries: { "@type": "PodcastSeries", name: "熊窝说", url: "https://xwlab.win/podcast/" },
      associatedMedia: { "@type": "MediaObject", contentUrl: "https://xwlab.win" + ep.audio, encodingFormat: "audio/mpeg" } },
    body: `<a class="back" href="/podcast/">← 熊窝说 · 播客</a><h1>${escH(ep.title)}</h1>
<p class="meta">${date} · 时长 ${escH(ep.duration || "")} · <a href="/news/${date}/">看当天的日报 →</a></p>
<p>${escH(ep.desc || "")}</p>
<audio controls preload="metadata" src="${escH(ep.audio)}"></audio>
<p>${ep.srt ? `<a href="${escH(ep.srt)}" download>⬇ SRT 字幕</a> · ` : ""}<a href="${escH(ep.audio)}" download>⬇ 音频</a> · <a href="/podcast/feed.xml">RSS 订阅</a></p>
<h2>完整文字稿</h2><div class="card tr">${escH(ep.transcript || "")}</div>`,
  });
}

async function seoDeal(request, env, slug) {
  const a = await assetJson(request, env, "/ai-deals/data.json");
  const deal = (a?.deals || []).find((x) => dealSlug(x.title) === slug);
  if (!deal) return notFound();
  return seoPage({
    title: `${deal.title} · AI 优惠情报站`,
    desc: (deal.desc || "").slice(0, 150),
    canonical: `https://xwlab.win/ai-deals/d/${slug}/`,
    jsonld: { "@context": "https://schema.org", "@type": "Offer", name: deal.title,
      description: deal.desc || "", url: `https://xwlab.win/ai-deals/d/${slug}/`,
      seller: { "@type": "Organization", name: "熊窝实验室" } },
    body: `<a class="back" href="/ai-deals/">← AI 优惠情报站</a><h1>${escH(deal.title)}</h1>
<p class="meta">最后核验于 ${escH(a.updated || "")} · 标签：${escH((deal.tags || []).join("、"))}</p>
<div class="card"><p>${escH(deal.desc || "")}</p></div>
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
    ["/ai-deals/", deals?.updated], ["/invest/", null], ["/skills/", null], ["/llms.txt", news?.date]];
  const dates = new Set((news?.archive || []).map((a) => a.date));
  (news?.items || []).forEach((i) => { const d = (i.published || "").slice(0, 10); if (d) dates.add(d); });
  dates.forEach((d) => urls.push([`/news/${d}/`, d]));
  (eps || []).forEach((e) => urls.push([`/podcast/ep/${e.date}/`, e.date]));
  (deals?.deals || []).forEach((x) => urls.push([`/ai-deals/d/${dealSlug(x.title)}/`, deals.updated]));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map(([u, lm]) => `<url><loc>https://xwlab.win${u}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}</url>`).join("\n")
    + "\n</urlset>\n";
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=1800" } });
}
