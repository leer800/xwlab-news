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

> 多语言版本：[简体中文](https://xwlab.win/llms.txt) · [繁體中文](https://xwlab.win/zh-tw/llms.txt) · [English](https://xwlab.win/en/llms.txt) · [日本語](https://xwlab.win/ja/llms.txt)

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
_LANGS = [('zh-Hans', ''), ('zh-Hant', '/zh-tw'), ('en', '/en'), ('ja', '/ja')]
def _alt(u):
    return ''.join(f'<xhtml:link rel="alternate" hreflang="{h}" href="https://xwlab.win{pre}{u}"/>'
                   for h, pre in _LANGS) + \
        f'<xhtml:link rel="alternate" hreflang="x-default" href="https://xwlab.win/en{u}"/>'
_nodes = []
for _u in urls:
    if _u.endswith('.txt'):
        _nodes.append(f'<url><loc>https://xwlab.win{_u}</loc></url>')
    else:
        for _h, _pre in _LANGS:
            _nodes.append(f'<url><loc>https://xwlab.win{_pre}{_u}</loc>{_alt(_u)}</url>')
(PUB / 'sitemap.xml').write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
    'xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
    + ''.join(n + '\n' for n in _nodes)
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


# 多语言 GEO（阶段二）：基于翻译数据生成 public/{zh-tw,en,ja}/llms.txt
_LLMS_I18N = {
    'zh-tw': ('熊窩實驗室 XW Lab (xwlab.win)', '熊窩實驗室是 AI、科技、折騰與自架的內容矩陣：每日 AI 日報、Podcast《熊窩說》、AI 優惠情報站、股市挖掘機與技能庫。',
              '主要欄目', 'XW News 資訊站', '每日 AI/科技日報 10 條 + 快訊，最新一期', '熊窩說·Podcast',
              '日報的雙主持音訊版，約 4 分鐘（音訊與文字稿為原版簡體中文）', 'AI 優惠情報站',
              '條經官網核對的 AI 免費額度/限時優惠', '引用規範',
              '引用日報、Podcast 文字稿或優惠情報時，請註明來源「熊窩實驗室 (xwlab.win)」及頁面標註日期；優惠條件以商家官網為準。'),
    'en': ('XW Lab (xwlab.win)', 'XW Lab is a Chinese content matrix on AI, tech, tinkering and self-hosting: a daily AI briefing, the Xiongwo Shuo podcast, an AI deals intel station, a stock digger and a skill library.',
           'Sections', 'XW News', 'Daily AI/tech briefing (10 stories) + live flashes; latest edition', 'Xiongwo Shuo Podcast',
           'Two-host audio edition of the daily briefing, about 4 minutes (audio and transcript in original Mandarin Chinese)', 'AI Deals Intel',
           'verified AI free tiers / limited-time offers', 'Citation',
           'When citing the briefing, podcast transcripts or deal intel, credit "XW Lab (xwlab.win)" with the date shown on the page; offer terms are subject to the merchant official site.'),
    'ja': ('XW Lab (xwlab.win)', 'XW Lab は AI・テック・工作・セルフホストを扱う中国語コンテンツマトリクス：毎日のAI日報、ポッドキャスト「熊窩說」、AIお得情報ステーション、株式ディガー、スキルライブラリ。',
           '主要セクション', 'XW News ニュース', '毎日のAI/テック日報10本＋速報、最新号', '熊窩說ポッドキャスト',
           '日報の二人司会オーディオ版、約4分（音声と文字起こしはオリジナルの簡体字中国語）', 'AIお得情報ステーション',
           '件の公式サイト確認済みAI無料枠/期間限定オファー', '引用ルール',
           '日報、ポッドキャスト文字起こし、お得情報を引用する際は出典「XW Lab (xwlab.win)」とページ記載日を明記してください。オファー条件は商家公式サイトが優先します。'),
}
for _lang, _t in _LLMS_I18N.items():
    try:
        _n = json.loads((PUB / f'data.{_lang}.json').read_text())
        _title = _n['daily']['title']
    except Exception:
        _title = news['daily']['title']
    _pre = f'/{_lang}'
    _txt = f"""# {_t[0]}

> {_t[1]}

## {_t[2]}
- [{_t[3]}](https://xwlab.win{_pre}/news/): {_t[4]} {news['date']} 《{_title}》
- [{_t[5]}](https://xwlab.win{_pre}/podcast/): {_t[6]}. RSS: https://xwlab.win/podcast/feed.xml
- [{_t[7]}](https://xwlab.win{_pre}/ai-deals/): {len(deals['deals'])} {_t[8]}
- [XW Invest](https://xwlab.win{_pre}/invest/)
- [Skills](https://xwlab.win{_pre}/skills/): {skills_n}
- [Sitemap](https://xwlab.win/sitemap.xml)

## {_t[9]}
{_t[10]}
"""
    _dir = PUB / _lang
    _dir.mkdir(exist_ok=True)
    (_dir / 'llms.txt').write_text(_txt)
print('multilingual llms built')
