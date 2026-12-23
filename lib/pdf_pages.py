"""Render a page range of a PDF to PNG, one file per page.

Usage: pdf_pages.py <pdf> <outdir> <fromPage> <toPage> <dpi>
Prints one absolute PNG path per line.
"""

import os
import sys

try:
    import pymupdf as fitz
except ImportError:  # older wheels expose it as fitz
    import fitz


def main() -> int:
    if len(sys.argv) != 6:
        print("usage: pdf_pages.py <pdf> <outdir> <fromPage> <toPage> <dpi>", file=sys.stderr)
        return 2
    pdf_path, out_dir, start, end, dpi = sys.argv[1:6]
    start = max(1, int(start))
    end = int(end)
    dpi = max(60, min(220, int(dpi)))

    os.makedirs(out_dir, exist_ok=True)
    with fitz.open(pdf_path) as doc:
        page_count = doc.page_count
        if start > page_count:
            print(f"start page {start} beyond {page_count}", file=sys.stderr)
            return 3
        end = min(end, page_count)
        for number in range(start, end + 1):
            page = doc.load_page(number - 1)
            pixmap = page.get_pixmap(dpi=dpi)
            path = os.path.join(out_dir, f"p{number:03d}.png")
            pixmap.save(path)
            print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
