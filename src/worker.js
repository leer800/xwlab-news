// XW News — xwlab.win 根域名 Worker
// 路由：/ -> 门户导航页；/news 与 /news/* -> 资讯站静态资源；
//       /ai-deals 与 /ai-deals/* -> AI 优惠情报站静态资源（路径即资产路径，不剥前缀）；
//       /podcast 与 /podcast/* -> 播客《熊窝说》页面静态资源（同上）；
//       /skills 与 /skills/* -> 熊窝技能库页静态资源（同上）；其余 404
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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

    if (["/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml"].includes(url.pathname)) {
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
