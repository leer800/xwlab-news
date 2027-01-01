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
<title>熊窝实验室 · XW Lab</title>
<style>
body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#faf8f4;color:#1c1917}
.wrap{max-width:720px;margin:0 auto;padding:64px 20px}
h1{font-size:34px;margin:0 0 8px}.sub{color:#78716c;margin:0 0 10px;line-height:1.7}
.grow{color:#57534e;margin:0 0 6px;font-size:15px;line-height:1.8}
.latest{color:#a8a29e;margin:0 0 30px;font-size:13.5px;line-height:1.8}
.latest a{color:#ea580c;text-decoration:none}
a.card{display:block;background:#fff;border:1px solid #e7e2da;border-radius:10px;padding:18px 20px;margin:0 0 12px;text-decoration:none;color:#1c1917}
a.card b{font-size:18px}a.card span{display:block;color:#78716c;margin-top:4px;font-size:14px}
a.card:hover{border-color:#ea580c}
</style></head><body><div class="wrap">
<h1>熊窝实验室</h1><p class="sub">XW Lab · 在熊窝里折腾 AI 和未来科技</p>
<p class="grow">这是一套会自己长大的系统：资讯站每天早上筛一遍全网，播客跟着日报出新一期，优惠情报逐条核对官网——每多一个技能，熊窝能自己干的活就多一件。</p>
<p class="latest" id="latest">最近更新加载中…</p>
<a class="card" href="/news/"><b>XW News 资讯站</b><span>AI、科技，每天替你筛一遍 — 每日日报 + 实时快讯</span></a>
<a class="card" href="/ai-deals/"><b>AI 优惠情报站</b><span>免费额度、限时活动与学生优惠，每天核对官网更新</span></a>
<a class="card" href="/podcast/"><b>熊窝说 · 播客</b><span>每天约四分钟，大熊和小窝聊透当天的 AI、科技日报</span></a>
<a class="card" href="/skills/"><b>熊窝技能库</b><span>AI 助手日常调用的 58 个技能：内容、研究、投研、工程与实战核验</span></a>
<a class="card" href="https://pool.xwlab.win/"><b>股票池</b><span>ai-stock-pool 自托管</span></a>
<a class="card" href="/invest/"><b>股市挖掘机 · XW Invest</b><span>今日精选主题、新闻深挖与公开研究报告</span></a>
</div>
<script>
(async()=>{const el=document.getElementById('latest');const parts=[];
try{const d=await(await fetch('/news/data.json')).json();
parts.push('今日日报 <a href="/news/">《'+d.daily.title+'》</a>');}catch(e){}
try{const t=await(await fetch('/podcast/feed.xml')).text();
const m=t.match(/<item>[\s\S]*?<title>([^<]+)<\/title>/);
if(m)parts.push('最新播客 <a href="/podcast/">'+m[1]+'</a>');}catch(e){}
el.innerHTML=parts.length?('最近更新：'+parts.join(' · ')):'资讯站与播客每日自动更新中';})();
</script>
<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "90bfe97530044c6a8ab09a200c62e9f0"}'></script><!-- End Cloudflare Web Analytics --></body></html>`;
