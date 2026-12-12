// XW News — xwlab.win 根域名 Worker
// 路由：/ -> 门户导航页；/news 与 /news/* -> 资讯站静态资源；
//       /ai-deals 与 /ai-deals/* -> AI 优惠情报站静态资源（路径即资产路径，不剥前缀）；
//       /podcast 与 /podcast/* -> 播客《熊窝说》页面静态资源（同上）；其余 404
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

    if (url.pathname === "/") {
      return new Response(PORTAL_HTML, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    return new Response("Not Found", { status: 404 });
  },
};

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
h1{font-size:34px;margin:0 0 8px}.sub{color:#78716c;margin:0 0 36px}
a.card{display:block;background:#fff;border:1px solid #e7e2da;border-radius:10px;padding:18px 20px;margin:0 0 12px;text-decoration:none;color:#1c1917}
a.card b{font-size:18px}a.card span{display:block;color:#78716c;margin-top:4px;font-size:14px}
a.card:hover{border-color:#ea580c}
</style></head><body><div class="wrap">
<h1>熊窝实验室</h1><p class="sub">XW Lab · 在熊窝里折腾 AI 和未来科技</p>
<a class="card" href="/news/"><b>XW News 资讯站</b><span>AI、科技，每天替你筛一遍 — 每日日报 + 实时快讯</span></a>
<a class="card" href="/ai-deals/"><b>AI 优惠情报站</b><span>免费额度、限时活动与学生优惠，每天核对官网更新</span></a>
<a class="card" href="/podcast/"><b>熊窝说 · 播客</b><span>每天约四分钟，大熊和小窝聊透当天的 AI、科技日报</span></a>
<a class="card" href="https://pool.xwlab.win/"><b>股票池</b><span>ai-stock-pool 自托管</span></a>
<a class="card" href="https://digger.xwlab.win/"><b>Super Digger</b><span>AI 投资分析</span></a>
</div></body></html>`;
