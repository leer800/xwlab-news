#!/usr/bin/env python3
"""抓取各源候选资讯，输出 data/candidates.json（只抓取，不做编辑加工）。"""
import json, re, sys, time, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from datetime import datetime, timezone

UA = {"User-Agent": "Mozilla/5.0 (XWNewsBot; +https://xwlab.win/news/)"}
def get(url, timeout=20):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()

def rss(url, source, limit=15):
    out = []
    try:
        root = ET.fromstring(get(url))
        ns = {"a": "http://www.w3.org/2005/Atom"}
        items = root.findall(".//item")
        entries = root.findall(".//a:entry", ns)
        if items:
            for it in items[:limit]:
                t = (it.findtext("title") or "").strip()
                link = (it.findtext("link") or "").strip()
                pub = (it.findtext("pubDate") or it.findtext("{http://purl.org/dc/elements/1.1/}date") or "").strip()
                desc = re.sub("<[^>]+>", "", it.findtext("description") or "").strip()[:300]
                if t and link: out.append({"source": source, "title": t, "url": link, "time": pub, "desc": desc})
        else:
            for e in entries[:limit]:
                t = (e.findtext("a:title", default="", namespaces=ns) or "").strip()
                link = ""
                for l in e.findall("a:link", ns):
                    if l.get("rel") in (None, "alternate"): link = l.get("href", ""); break
                pub = (e.findtext("a:published", default="", namespaces=ns) or e.findtext("a:updated", default="", namespaces=ns) or "").strip()
                desc = re.sub("<[^>]+>", "", e.findtext("a:summary", default="", namespaces=ns) or "").strip()[:300]
                if t and link: out.append({"source": source, "title": t, "url": link, "time": pub, "desc": desc})
    except Exception as ex:
        print(f"[warn] RSS {source} failed: {ex}", file=sys.stderr)
    return out

def hn(limit=30):
    out = []
    try:
        ids = json.loads(get("https://hacker-news.firebaseio.com/v0/topstories.json"))[:60]
        for i in ids:
            try:
                it = json.loads(get(f"https://hacker-news.firebaseio.com/v0/item/{i}.json", 10))
            except Exception: continue
            if not it or it.get("dead") or not it.get("title"): continue
            out.append({"source": "Hacker News", "title": it["title"],
                        "url": it.get("url") or f"https://news.ycombinator.com/item?id={i}",
                        "time": datetime.fromtimestamp(it.get("time", 0), timezone.utc).isoformat(),
                        "score": it.get("score", 0), "comments": it.get("descendants", 0),
                        "hn_url": f"https://news.ycombinator.com/item?id={i}"})
            if len(out) >= limit: break
    except Exception as ex:
        print(f"[warn] HN failed: {ex}", file=sys.stderr)
    return out

def hf_papers(limit=10):
    out = []
    try:
        data = json.loads(get("https://huggingface.co/api/daily_papers"))
        for d in data[:limit]:
            p = d.get("paper", {})
            out.append({"source": "Hugging Face Papers", "title": (p.get("title") or "").strip(),
                        "url": f"https://huggingface.co/papers/{p.get('id','')}",
                        "time": d.get("publishedAt", ""), "desc": (p.get("summary") or "")[:300],
                        "score": p.get("upvotes", 0)})
    except Exception as ex:
        print(f"[warn] HF failed: {ex}", file=sys.stderr)
    return out

def v2ex(limit=10):
    out = []
    try:
        data = json.loads(get("https://www.v2ex.com/api/topics/hot.json"))
        for t in data[:limit]:
            out.append({"source": "V2EX", "title": t.get("title", ""), "url": t.get("url", ""),
                        "time": datetime.fromtimestamp(t.get("created", 0), timezone.utc).isoformat(),
                        "desc": (t.get("content") or "")[:300], "comments": t.get("replies", 0)})
    except Exception as ex:
        print(f"[warn] V2EX failed: {ex}", file=sys.stderr)
    return out

def bilibili_hot(limit=15):
    # 中文热榜线索源（2027-01-01 Frank 批准）：经 newsnow 公共实例只读抓 B站热搜快照，
    # 无凭证/不登录。只进候选池作选题线索、不直接成稿，进稿前须回源复核；
    # 公共实例是单点依赖，任何失败/结构异常/链接域名不合规都整源丢弃、静默跳过，不拖垮日报。
    out = []
    try:
        data = json.loads(get("https://newsnow.busiyi.world/api/s?id=bilibili-hot-search&latest", 10))
        if data.get("status") not in ("success", "cache") or data.get("id") != "bilibili-hot-search":
            raise ValueError(f"unexpected payload status={data.get('status')!r} id={data.get('id')!r}")
        items = data.get("items")
        if not isinstance(items, list) or not items:
            raise ValueError("items missing or empty")
        updated = data.get("updatedTime")
        fetched = (datetime.fromtimestamp(updated / 1000, timezone.utc).isoformat()
                   if isinstance(updated, (int, float)) and updated > 0 else "")
        for rank, it in enumerate(items[:limit], 1):
            title = (it.get("title") or "").strip()
            url = (it.get("url") or "").strip()
            parsed = urllib.parse.urlparse(url)
            host = parsed.hostname or ""
            if not title or parsed.scheme != "https" or not (host == "bilibili.com" or host.endswith(".bilibili.com")):
                raise ValueError(f"non-compliant item rank={rank} title={title!r} url={url!r}")
            out.append({"source": "B站热搜", "title": title, "url": url, "time": fetched,
                        "desc": f"B站热搜第{rank}名；中文热榜线索源（newsnow 公共实例），仅作选题线索，进稿前须回源复核。",
                        "hot_rank": rank})
    except Exception as ex:
        print(f"[warn] B站热搜 (newsnow) failed, skipped: {ex}", file=sys.stderr)
        return []
    return out

all_items = []
all_items += hn()
all_items += hf_papers()
all_items += v2ex()
all_items += rss("https://techcrunch.com/category/artificial-intelligence/feed/", "TechCrunch AI")
all_items += rss("https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "The Verge AI")
all_items += rss("https://feeds.arstechnica.com/arstechnica/technology-lab", "Ars Technica")
all_items += rss("https://simonwillison.net/atom/everything/", "Simon Willison", 8)
all_items += rss("https://www.producthunt.com/feed", "Product Hunt", 10)
# 36氪必须带 www：裸域名 36kr.com/feed 返回的是反爬 HTML 页，不是 RSS（2026-12-06 实测）
all_items += rss("https://www.36kr.com/feed", "36氪", 12)
all_items += rss("https://sspai.com/feed", "少数派", 8)
all_items += bilibili_hot()
all_items += rss("https://openai.com/news/rss.xml", "OpenAI", 8)
all_items += rss("https://blog.google/technology/ai/rss/", "Google AI", 8)
all_items += rss("https://www.technologyreview.com/feed/", "MIT Tech Review", 8)
# 2026-12-06 吸收 Monk News 源单新增：技术社区 + AI 通讯 + 自我成长组
all_items += rss("https://lobste.rs/rss", "Lobsters", 12)
all_items += rss("https://www.latent.space/feed", "Latent Space", 8)
all_items += rss("https://importai.substack.com/feed", "Import AI", 6)
all_items += rss("https://bigthink.com/feed/", "Big Think", 8)
all_items += rss("https://fs.blog/feed/", "Farnam Street", 6)
all_items += rss("https://nesslabs.com/feed", "Ness Labs", 6)
# James Clear 未加：其官方 feed 停更于 2020-01、3-2-1 通讯无可用 RSS（2026-12-06 实测）

seen, uniq = set(), []
for it in all_items:
    if it["url"] and it["url"] not in seen and it["title"]:
        seen.add(it["url"]); uniq.append(it)
uniq.sort(key=lambda x: (x.get("score") or 0), reverse=True)
path = sys.argv[1] if len(sys.argv) > 1 else "data/candidates.json"
with open(path, "w", encoding="utf-8") as f:
    json.dump({"fetched_at": datetime.now(timezone.utc).isoformat(), "count": len(uniq), "items": uniq}, f, ensure_ascii=False, indent=1)
print(f"OK {len(uniq)} candidates -> {path}")
from collections import Counter
print(Counter(i["source"] for i in uniq))
