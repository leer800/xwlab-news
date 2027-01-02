#!/usr/bin/env python3
"""xwlab.win 增量翻译引擎（多语言阶段二，docs/I18N_PHASE2_SPEC.md）。

- OpenAI 兼容接口：环境变量 I18N_API_BASE / I18N_API_KEY / I18N_MODEL
- 字段级 SHA-256 指纹缓存 .i18n-cache/{dataset}.{lang}.json，命中零 API 调用
- 术语表 scripts/i18n_glossary.json 强制注入
- 非阻塞降级：任何失败打印告警并以 0 退出，绝不阻塞中文发布
- 播客仅译 title/desc，产物为元数据叠加包 episodes.meta.{lang}.json（情况 A）
用法：translate_json.py --target {daily|podcast|intel} [--langs zh-tw,en,ja]
      [--recent N] [--dry-run]
"""
import argparse, copy, hashlib, json, os, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / ".i18n-cache"
GLOSSARY = json.loads((ROOT / "scripts/i18n_glossary.json").read_text())

DATASETS = {
    "daily": {
        "src": "public/data.json",
        "out": "public/data.{lang}.json",
        "records": lambda d: [("daily", {k: d["daily"].get(k, "") for k in ("title", "intro", "date_text")})]
        + [(f"dc:{i['id']}", {"comment": i.get("comment", "")}) for i in d["daily"]["items"]]
        + [(f"item:{i['id']}", {k: i.get(k, "") for k in ("title", "summary", "points", "take", "category")}
            | {"tags": i.get("tags", [])}) for i in d["items"]],
    },
    "podcast": {
        "src": "public/podcast/episodes.json",
        "out": "public/podcast/episodes.meta.{lang}.json",
        "records": lambda eps: [(e["date"], {"title": e["title"], "desc": e["desc"]}) for e in eps],
    },
    "intel": {
        "src": "public/ai-deals/data.json",
        "out": "public/ai-deals/data.{lang}.json",
        "records": lambda d: [(str(i), {k: deal.get(k, "") for k in
            ("title", "benefit_headline", "gotcha_warning")}
            | {"tags": deal.get("tags", []), "prereq_tags": deal.get("prereq_tags", [])})
            for i, deal in enumerate(d["deals"])],
    },
}


def fingerprint(fields) -> str:
    return hashlib.sha256(json.dumps(fields, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def atomic_write(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1))
    os.replace(tmp, path)


def call_llm(lang, batch):
    """batch: [(key, fields)] -> {key: translated_fields}；失败抛异常由上层降级。"""
    base = os.environ.get("I18N_API_BASE", "https://api.openai.com/v1")
    key = os.environ["I18N_API_KEY"]
    model = os.environ.get("I18N_MODEL", "gpt-4o-mini")
    lang_name = {"zh-tw": "繁體中文（台港用詞）", "en": "English", "ja": "日本語"}[lang]
    prompt = (
        f"把下面 JSON 中每条记录的字段值翻译成{lang_name}，返回同样结构的 JSON 对象"
        f"（键为记录 id，值为字段对象）。规则：品牌/模型名/股票代码/URL/数字/金额不译；"
        f"术语表：{json.dumps(GLOSSARY, ensure_ascii=False)}；空字符串保持空；"
        f"tags 数组逐个翻译。只输出 JSON，不要解释。\n"
        + json.dumps(dict(batch), ensure_ascii=False)
    )
    body = json.dumps({
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "response_format": {"type": "json_object"},
        "temperature": 0.2,
    }).encode()
    req = urllib.request.Request(base.rstrip("/") + "/chat/completions", data=body,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        resp = json.loads(r.read())
    out = json.loads(resp["choices"][0]["message"]["content"])
    for k, fields in batch:  # 严格校验条数与字段
        if k not in out or any(f not in out[k] for f in fields):
            raise ValueError(f"翻译返回缺字段: {k}")
    return out


def translate_dataset(target, lang, recent=None, dry_run=False):
    cfg = DATASETS[target]
    data = json.loads((ROOT / cfg["src"]).read_text())
    records = cfg["records"](data)
    if recent:
        records = records[:recent] if target != "daily" else records
    cache_path = CACHE_DIR / f"{target}.{lang}.json"
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    todo = [(k, f) for k, f in records
            if cache.get(k, {}).get("hash") != fingerprint(f)]
    chars = sum(len(json.dumps(f, ensure_ascii=False)) for _, f in todo)
    print(f"[{target}/{lang}] 记录 {len(records)}，待译 {len(todo)}，约 {chars} 字符，"
          f"缓存命中 {len(records) - len(todo)}")
    if dry_run or not todo:
        return
    if not os.environ.get("I18N_API_KEY"):
        print(f"[{target}/{lang}] 警告：未配置 I18N_API_KEY，跳过翻译（中文发布不受影响）")
        return
    for i in range(0, len(todo), 8):
        batch = todo[i:i + 8]
        for attempt in range(3):
            try:
                out = call_llm(lang, batch)
                break
            except Exception as e:
                if attempt == 2:
                    print(f"[{target}/{lang}] 警告：批次翻译失败（{e}），保留既有译文")
                    out = {}
                else:
                    time.sleep(2 ** attempt * 2)
        for k, f in batch:
            if k in out:
                cache[k] = {"hash": fingerprint(f), "fields": out[k]}
    atomic_write(cache_path, cache)
    write_output(target, lang, data, cache)


def write_output(target, lang, data, cache):
    out_path = ROOT / DATASETS[target]["out"].format(lang=lang)
    tr = {k: v["fields"] for k, v in cache.items()}
    if target == "podcast":
        atomic_write(out_path, {k: tr[k] for k in tr if k in {e["date"] for e in data}})
    elif target == "daily":
        d = copy.deepcopy(data)
        if "daily" in tr:
            d["daily"].update(tr["daily"])
        for i in d["daily"]["items"]:
            if f"dc:{i['id']}" in tr:
                i.update(tr[f"dc:{i['id']}"])
        for i in d["items"]:
            if f"item:{i['id']}" in tr:
                i.update(tr[f"item:{i['id']}"])
        atomic_write(out_path, d)
    else:
        d = copy.deepcopy(data)
        for idx, deal in enumerate(d["deals"]):
            if str(idx) in tr:
                deal.update(tr[str(idx)])
        atomic_write(out_path, d)
    print(f"[{target}/{lang}] 已写 {out_path.relative_to(ROOT)}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--target", required=True, choices=list(DATASETS))
    ap.add_argument("--langs", default="zh-tw,en,ja")
    ap.add_argument("--recent", type=int)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    for lang in args.langs.split(","):
        try:
            translate_dataset(args.target, lang.strip(), args.recent, args.dry_run)
        except Exception as e:  # 非阻塞降级
            print(f"[{args.target}/{lang}] 警告：翻译失败（{e}），中文发布不受影响")
    return 0


if __name__ == "__main__":
    sys.exit(main())
