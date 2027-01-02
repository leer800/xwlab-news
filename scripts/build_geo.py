#!/usr/bin/env python3
"""GEO: 生成 llms.txt / llms-full.txt / robots.txt / sitemap.xml（public/）。"""
import json, urllib.request
from pathlib import Path
ROOT = Path(__file__).parent.parent
PUB = ROOT / 'public'
news = json.loads((PUB / 'data.json').read_text())
deals = json.loads((PUB / 'ai-deals/data.json').read_text())
skills_n = (PUB / 'skills/index.html').read_text().count('class="skill"')

llms = f"""# 熊窝实验室 XW Lab (xwlab.win)

> 熊窝实验室是 AI、科技、折腾与自托管的中文内容矩阵：每日 AI 日报、播客《熊窝说》、AI 优惠情报站、股市挖掘机与技能库。内容由 Muse 每日自动编辑发布。

## 主要栏目
- [XW News 资讯站](https://xwlab.win/news/): 每日 AI/科技日报 10 条 + 快讯，{news['date']} 最新一期《{news['daily']['title']}》
- [熊窝说·播客](https://xwlab.win/podcast/): 日报的双主持音频版，约 4 分钟，RSS: https://xwlab.win/podcast/feed.xml
- [AI 优惠情报站](https://xwlab.win/ai-deals/): {len(deals['deals'])} 条经官网核对的 AI 免费额度/限时优惠，按场景筛选
- [股市挖掘机 XW Invest](https://xwlab.win/invest/): A 股主题与候选信号每日快照
- [熊窝技能库](https://xwlab.win/skills/): {skills_n} 个 Muse 技能清单
- [订阅 vs. API 回本计算器](https://xwlab.win/tools/ai-cost-calculator/): 按用量/上下文/缓存命中率算订阅月费与 API 按量计费谁划算，价格逐项标注核验日期
- [Agent 规则文件拼装器](https://xwlab.win/tools/agent-rules-builder/): 勾选技术栈与协作纪律，本地生成 AGENTS.md/CLAUDE.md/Cursor/Trae 规则文件与长任务状态包，零 LLM 调用、实时 Token 估算、一键打包 zip
- [Skill / MCP 静态安全体检器](https://xwlab.win/tools/skill-scanner/): 粘贴或拖入 SKILL.md/mcp.json/.cursorrules，24 条规则 100% 浏览器本地排查凭证窃取、隐藏 Prompt 注入与 MCP 越权配置，带行号定位与修复建议，内容绝不上传

## 独立详情页（服务端渲染，爬虫可直接读正文）
- 每日日报: https://xwlab.win/news/YYYY-MM-DD/（如 https://xwlab.win/news/{news['date']}/）
- 播客单集（含完整文字稿）: https://xwlab.win/podcast/ep/YYYY-MM-DD/
- 优惠条目（标注最后核验日期）: https://xwlab.win/ai-deals/d/<slug>/，全部条目见 sitemap.xml
- 站点地图: https://xwlab.win/sitemap.xml

## 纯文本全文
- [llms-full.txt](https://xwlab.win/llms-full.txt): 当日日报全文 + AI 优惠清单，供 AI 助手引用

## 引用规范
引用日报、播客文字稿或优惠情报时，请注明来源「熊窝实验室 (xwlab.win)」及页面标注的日期/核验日期；优惠条件以商家官网为准。
"""
(PUB / 'llms.txt').write_text(llms)

lines = [f"# 熊窝实验室 · 纯文本版（{news['date']}）", '',
         f"## XW News 日报：{news['daily']['title']}", news['daily'].get('intro', ''), '']
for it in news['daily']['items']:
    lines.append(f"- {it.get('title','')}：{it.get('comment') or it.get('summary','')}")
lines += ['', '## 今日快讯']
for it in news['items'][:24]:
    lines.append(f"- [{it.get('cat','')}] {it.get('title','')}：{it.get('summary','')}（{it.get('url','')}）")
lines += ['', f"## AI 优惠情报站（{deals['updated']} 更新，共 {len(deals['deals'])} 条）"]
for d in deals['deals']:
    lines.append(f"- {d['title']}：{d['desc']}")
lines += ['', '来源：https://xwlab.win/']
(PUB / 'llms-full.txt').write_text('\n'.join(lines) + '\n')

ROBOTS = """User-agent: *
Allow: /

# 显式放行主流 AI 搜索与引用爬虫（GEO，2027-01-02）
User-agent: OAI-SearchBot
Allow: /

User-agent: GPTBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: Bingbot
Allow: /

Sitemap: https://xwlab.win/sitemap.xml
"""
(PUB / 'robots.txt').write_text(ROBOTS)

# sitemap 静态兜底（线上由 Worker 动态生成同内容，此处保持仓库文件同步）
def deal_slug(title):
    h = 5381
    for ch in str(title or ''):
        h = ((h << 5) + h + ord(ch)) & 0xFFFFFFFF
    import re
    words = '-'.join(re.findall(r'[a-z0-9]+', str(title or '').lower())[:3])
    return (words + '-' if words else 'deal-') + format(h, '08x')

try:
    eps = json.loads((PUB / 'podcast/episodes.json').read_text())
except Exception:
    eps = []
urls = ['/', '/news/', '/podcast/', '/ai-deals/', '/invest/', '/skills/', '/tools/ai-cost-calculator/', '/tools/agent-rules-builder/', '/tools/skill-scanner/', '/llms.txt']
dates = {a['date'] for a in news.get('archive', [])}
dates |= {(i.get('published') or '')[:10] for i in news.get('items', []) if i.get('published')}
urls += [f'/news/{d}/' for d in sorted(dates, reverse=True)]
urls += [f"/podcast/ep/{e['date']}/" for e in eps]
urls += [f"/ai-deals/d/{deal_slug(d['title'])}/" for d in deals['deals']]
(PUB / 'sitemap.xml').write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + ''.join(f'<url><loc>https://xwlab.win{u}</loc></url>\n' for u in urls)
    + '</urlset>\n')

# IndexNow 主动推送（Bing 等，2027-01-02 接入）：日报生成后通知抓取当日新页。
# 失败只打印不阻断（build_geo 本身失败不阻断日报交付）。
INDEXNOW_KEY = 'e85b823108918f4954a5db3a7ef0222c'
try:
    today = news['date']
    payload = json.dumps({
        'host': 'xwlab.win', 'key': INDEXNOW_KEY,
        'keyLocation': f'https://xwlab.win/{INDEXNOW_KEY}.txt',
        'urlList': ['https://xwlab.win/', 'https://xwlab.win/news/',
                    f'https://xwlab.win/news/{today}/',
                    f'https://xwlab.win/podcast/ep/{today}/',
                    'https://xwlab.win/podcast/', 'https://xwlab.win/ai-deals/',
                    'https://xwlab.win/sitemap.xml'],
    }).encode()
    req = urllib.request.Request('https://api.indexnow.org/indexnow', data=payload,
                                 headers={'Content-Type': 'application/json; charset=utf-8'})
    with urllib.request.urlopen(req, timeout=20) as r:
        print('IndexNow ping:', r.status)
except Exception as e:
    print('IndexNow ping failed (non-blocking):', e)

print('GEO files built:', news['date'], len(deals['deals']), 'deals,', len(urls), 'sitemap urls')
