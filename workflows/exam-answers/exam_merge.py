# -*- coding: utf-8 -*-
"""Merge an original question paper with an answer PDF: paper pages first, answers after.

Usage:
  python exam_merge.py --paper PAPER.pdf [--pages 1-7|9-15|all] --answers ANSWERS.pdf --out OUT.pdf [--title "..."]

Requires PyMuPDF (imported as fitz).
"""
import argparse, os, sys


def parse_pages(s):
    s = (s or "all").strip().lower()
    if s in ("all", "", "-"):
        return None
    if "-" in s:
        a, b = s.split("-", 1)
        return (int(a) - 1, int(b) - 1)          # inclusive, 0-based
    n = int(s) - 1
    return (n, n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--paper", required=True)
    ap.add_argument("--pages", default="all")
    ap.add_argument("--answers", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--title", default="")
    a = ap.parse_args()

    import fitz

    rng = parse_pages(a.pages)
    out = fitz.open()

    src = fitz.open(a.paper)
    if rng:
        out.insert_pdf(src, from_page=rng[0], to_page=rng[1])
    else:
        out.insert_pdf(src)
    src.close()

    ans = fitz.open(a.answers)
    out.insert_pdf(ans)
    ans.close()

    if a.title:
        out.set_metadata({"title": a.title, "author": "", "subject": "", "keywords": ""})
    out.save(a.out, garbage=4, deflate=True)
    print("wrote %s (%d pages)" % (a.out, out.page_count))
    out.close()


if __name__ == "__main__":
    main()
