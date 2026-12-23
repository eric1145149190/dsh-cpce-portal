#!/usr/bin/env python3
"""pdf_index.py —— 先给索引，再按页取正文。

设计上抄的是 dsh-plugin-pdf-reader 那三个真有用的点，丢掉它那套
Java 主引擎 / WASM 降级 / 双引擎两套失败模式：

  1) 判定块：一次调用只回「多少页、多少字符、哪些页有问题、建议怎么读」，
     正文不进上下文；正文落盘到 content.md，按真页码再取。
  2) 真页码寻址：--page / --pages 用的是 PDF 自己的页码，不是数组下标。
  3) sha256 缓存：同一份文件第二次取页直接读盘，不再解析。
  4) 自曝其短：扫描件、串码页主动标出来，不让模型拿一份残卷当全文。

本脚本独有的一条（对应 SOP §3「不要相信纯文本提取的数字」）：
  串码检测 —— 英数卷里混进泰米尔/希伯来/天城文/私用区字符，
  就是字体缺字导致的数值错位，那几页必须渲染核对。

用法：
    python pdf_index.py 卷子.pdf                    # 索引（< 6000 字符时连正文一起给）
    python pdf_index.py 卷子.pdf --heads            # 每页首行，拆「一个 PDF 装两套卷」
    python pdf_index.py 卷子.pdf --page 3           # 取第 3 页正文
    python pdf_index.py 卷子.pdf --pages 9-15       # 取一段
    python pdf_index.py 卷子.pdf --grep "grain size"  # 只回命中的页码
    python pdf_index.py 卷子.pdf --page 3 --offset 1200 --max-chars 800   # 页内续读
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

try:
    import pymupdf
except ImportError:  # 老版本只有 fitz
    import fitz as pymupdf

DEFAULT_CACHE = Path("build") / ".pdfcache"
SMALL_DOC_CHARS = 6000          # 小于这个字符数，一次调用直接给全文
SCAN_CHARS_PER_PAGE = 250       # 每页低于这个字符数，判扫件（只有页眉页脚文字）
SUSPICIOUS_SCRIPTS = (
    "TAMIL", "HEBREW", "DEVANAGARI", "THAI", "ARABIC", "BENGALI", "TELUGU",
    "KANNADA", "MALAYALAM", "GUJARATI", "GURMUKHI", "ORIYA", "SINHALA",
    "TIBETAN", "MYANMAR", "KHMER", "LAO", "ETHIOPIC", "ARMENIAN", "GEORGIAN",
)


# ---------------------------------------------------------------- 抽取

def page_text(page) -> str:
    """整页纯文本；保留行序，去掉多余空行。"""
    raw = page.get_text("text")
    lines = [ln.rstrip() for ln in raw.splitlines()]
    return "\n".join(ln for ln in lines if ln.strip())


def first_line(text: str, limit: int = 64) -> str:
    for ln in text.splitlines():
        s = ln.strip()
        if len(s) >= 3:
            return s[:limit]
    return ""


def garble_hits(text: str, allow: tuple[str, ...] = ()) -> dict[str, int]:
    """数「不该出现的字符」：异体文字脚本、私用区、替换字符。

    私用区（PUA）单独算一类：符号字体（Wingdings 的勾选框）本来就落在那里，
    不能算串码；只有异体脚本和替换字符才是字体缺字的硬信号。
    """
    hits: dict[str, int] = {}
    for ch in text:
        cp = ord(ch)
        if ch == "\ufffd":
            hits["U+FFFD"] = hits.get("U+FFFD", 0) + 1
            continue
        if 0xE000 <= cp <= 0xF8FF:
            hits["符号字形PUA"] = hits.get("符号字形PUA", 0) + 1
            continue
        else:
            try:
                name = unicodedata.name(ch)
            except ValueError:
                continue
            key = next((s for s in SUSPICIOUS_SCRIPTS
                        if name.startswith(s) and s not in allow), None)
            if key is None:
                continue
        hits[key] = hits.get(key, 0) + 1
    return hits


def sample_around(text: str, width: int = 28) -> str:
    """取第一个可疑字符前后的原文，方便一眼看出烂在哪。"""
    for i, ch in enumerate(text):
        if ch == "\ufffd":
            bad = True
        else:
            try:
                name = unicodedata.name(ch)
            except ValueError:
                continue
            bad = any(name.startswith(s) for s in SUSPICIOUS_SCRIPTS)
        if bad:
            a, b = max(0, i - width), min(len(text), i + width)
            return re.sub(r"\s+", " ", text[a:b]).strip()
    return ""


# ---------------------------------------------------------------- 索引

def build_index(pdf: Path, allow_scripts: tuple[str, ...]) -> dict:
    doc = pymupdf.open(pdf)
    pages = []
    for i, page in enumerate(doc):
        text = page_text(page)
        hits = garble_hits(text, allow_scripts)
        hard = {k: v for k, v in hits.items() if k != "符号字形PUA"}
        scan = len(text) < SCAN_CHARS_PER_PAGE
        pages.append({
            "page": i + 1,
            "chars": len(text),
            "head": first_line(text),
            "garbled": hard,
            "symbols": hits.get("符号字形PUA", 0),
            "sample": sample_around(text) if hard else "",
            "scan": scan,
            "text": text,
        })
    n = doc.page_count
    doc.close()

    total = sum(p["chars"] for p in pages)
    dirty = [p["page"] for p in pages if p["garbled"]]
    scans = [p["page"] for p in pages if p["scan"]]

    if total < n * SCAN_CHARS_PER_PAGE:
        verdict = "scan"          # 整份没有文字层
    elif dirty:
        verdict = "dirty"         # 有文字层，但某些页串码
    elif scans:
        verdict = "mixed"         # 个别页是图片
    else:
        verdict = "ok"
    return {
        "pdf": str(pdf),
        "pages": n,
        "chars": total,
        "tokens": round(total / 4),
        "verdict": verdict,
        "dirty": dirty,
        "scans": scans,
        "split": find_split(pages),
        "per_page": pages,
    }


FOOTER_RE = re.compile(r"Page\s+(\d+)\s+of\s+(\d+)")


def find_split(pages: list[dict]) -> list[int]:
    """一个 PDF 里装了两套卷时，页脚会从 `Page 1 of N` 重新开始 —— 找出分界页。"""
    out: list[int] = []
    for i, p in enumerate(pages[1:], start=2):
        m = FOOTER_RE.search(p["text"])
        prev = FOOTER_RE.search(pages[i - 2]["text"])
        if m and m.group(1) == "1" and prev and prev.group(1) != "1":
            out.append(i)
    return out


def print_index(idx: dict, heads_only: bool = False, cache: Path | None = None) -> None:
    pages = idx["per_page"]
    print(f"PDF      {Path(idx['pdf']).name}")
    if cache:
        print(f"CACHE    {cache}")
    print(f"PAGES    {idx['pages']}                "
          f"CHARS {idx['chars']:,}                ≈TOKENS {idx['tokens']:,}")
    print(f"VERDICT  {idx['verdict']}"
          + (f"   串码页 {idx['dirty']}" if idx["dirty"] else "")
          + (f"   扫描/图片页 {idx['scans']}" if idx["scans"] else ""))
    if idx.get("split"):
        seg = ", ".join(f"p{s} 起" for s in idx["split"])
        print(f"SPLIT    {seg} 页脚重新从 Page 1 开始 —— 一个 PDF 里装了多套卷")

    shown = pages if (heads_only or idx["pages"] <= 40) else [
        p for p in pages if p["garbled"] or p["scan"]]
    if shown:
        print("PER-PAGE" + ("" if len(shown) == len(pages)
                            else f"（{len(pages)} 页只列有问题的 {len(shown)} 页；--heads 看全部首行）"))
        for p in shown:
            flag = "DIRTY" if p["garbled"] else ("SCAN" if p["scan"] else "ok   ")
            g = ""
            if p["garbled"]:
                g = "  <- " + ", ".join(f"{k}×{v}" for k, v in p["garbled"].items())
            elif p["symbols"]:
                g = f"  <- 符号字形×{p['symbols']}（勾选框之类，不算串码）"
            print(f"  p{p['page']:<3} {p['chars']:>6,}  {flag}  {p['head'][:58]}{g}")

    for p in pages:
        if p["garbled"]:
            print(f"串码样例 p{p['page']}: {p['sample']}")

    print("SUGGEST  " + suggest(idx))


def suggest(idx: dict) -> str:
    v, dirty, scans = idx["verdict"], idx["dirty"], idx["scans"]
    if v == "scan":
        return "无文字层 —— 走 pdf2png.py / office_render + read_image，别指望抽文本"
    if v == "ok":
        return "正文可整读；数字 / 图仍按 SOP §3 抽渲染页核对"
    if v == "dirty":
        pages = ",".join(map(str, dirty))
        return (f"正文可读，但 p{pages} 有串码 —— 这几页必须渲染核对："
                f"office_render(pdf, pages=[{pages}], dpi=105)")
    return (f"混合：图片页 {scans} 要渲染，其余可读；"
            f"渲染：office_render(pdf, pages={scans}, dpi=105)")


# ---------------------------------------------------------------- 输出正文

def emit_pages(idx: dict, pages: list[int], offset: int, max_chars: int) -> None:
    for n in pages:
        if not 1 <= n <= idx["pages"]:
            print(f"!! 页码 {n} 越界（共 {idx['pages']} 页）", file=sys.stderr)
            continue
        p = idx["per_page"][n - 1]
        text = p["text"]
        chunk = text[offset:offset + max_chars] if max_chars else text[offset:]
        print(f"{{{{ {n}- PAGE {n} -}}}}  chars={p['chars']}"
              + (f"  offset={offset}" if offset else "")
              + ("  !!! 此页有串码，数字必须渲染核对" if p["garbled"] else ""))
        if p["scan"]:
            print("(此页几乎无文字层 —— 需渲染看图)")
        print(chunk)
        rest = p["chars"] - offset - len(chunk)
        if rest > 0:
            print(f"... 本页还有 {rest} 字符，续读加 --page {n} "
                  f"--offset {offset + len(chunk)}")


def parse_ranges(spec: str, total: int) -> list[int]:
    out: list[int] = []
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            a = 1 if not a.strip() else int(a)
            b = total if not b.strip() else int(b)
            out.extend(range(a, b + 1))
        else:
            out.append(int(part))
    return out


# ---------------------------------------------------------------- main

def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="先给索引，再按页取正文（PDF 上下文预算）")
    ap.add_argument("pdf", help="PDF 路径")
    ap.add_argument("--page", type=int, help="只取这一页")
    ap.add_argument("--pages", help='取一段，如 "5-8" 或 "1,3,9-11"')
    ap.add_argument("--heads", action="store_true", help="只列每页首行（拆多套卷）")
    ap.add_argument("--grep", help="只回命中关键词的页码")
    ap.add_argument("--offset", type=int, default=0, help="页内续读起点")
    ap.add_argument("--max-chars", type=int, default=0, help="页内最多输出多少字符（0=整页）")
    ap.add_argument("--json", action="store_true", help="索引以 JSON 输出（不含正文）")
    ap.add_argument("--cache", default=str(DEFAULT_CACHE), help=f"缓存目录，默认 {DEFAULT_CACHE}")
    ap.add_argument("--allow-script", action="append", default=[],
                    help="把某个文字脚本从「可疑」里排除，如 --allow-script HEBREW")
    args = ap.parse_args(argv)

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    pdf = Path(args.pdf)
    if not pdf.exists():
        print(f"!! 文件不存在：{pdf}", file=sys.stderr)
        return 2

    sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
    cache_dir = Path(args.cache) / sha[:16]
    cache_json = cache_dir / "index.json"
    allow = tuple(s.upper() for s in args.allow_script)

    if cache_json.exists():
        idx = json.loads(cache_json.read_text(encoding="utf-8"))
        hit_cache = True
    else:
        try:
            idx = build_index(pdf, allow)
        except Exception as exc:
            print(f"!! 解析失败：{exc}", file=sys.stderr)
            return 3
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_json.write_text(json.dumps(idx, ensure_ascii=False), encoding="utf-8")
        (cache_dir / "content.md").write_text(
            "\n\n".join(f"<!-- page {p['page']} -->\n{p['text']}" for p in idx["per_page"]),
            encoding="utf-8")
        hit_cache = False

    if args.json:
        print(json.dumps({k: v for k, v in idx.items() if k != "per_page"}
                         | {"per_page": [{k: v for k, v in p.items() if k != "text"}
                                         for p in idx["per_page"]]},
                         ensure_ascii=False, indent=2))
        return 0

    print_index(idx, heads_only=args.heads, cache=None if hit_cache else cache_dir)

    if args.grep:
        pat = re.compile(re.escape(args.grep), re.IGNORECASE)
        hits = [(p["page"], len(pat.findall(p["text"]))) for p in idx["per_page"]]
        hits = [(n, c) for n, c in hits if c]
        print(f"GREP     {args.grep!r} -> "
              + (", ".join(f"p{n}×{c}" for n, c in hits) if hits else "无命中"))
        return 0

    if args.page:
        emit_pages(idx, [args.page], args.offset, args.max_chars)
    elif args.pages:
        emit_pages(idx, parse_ranges(args.pages, idx["pages"]), args.offset, args.max_chars)
    elif not args.heads and idx["verdict"] != "scan" and idx["chars"] < SMALL_DOC_CHARS:
        print(f"\n===== 全文（{idx['chars']} 字符 < {SMALL_DOC_CHARS}，一次给完）=====\n")
        emit_pages(idx, list(range(1, idx["pages"] + 1)), 0, 0)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
