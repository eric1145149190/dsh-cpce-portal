"""Read a PDF's text layer page by page with PyMuPDF.

Usage: pdf_text.py <pdf>
Prints one JSON object: {"pageCount": n, "pages": ["...", ...]}.
"""

import json
import sys

try:
    import pymupdf as fitz
except ImportError:  # older wheels expose it as fitz
    import fitz


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: pdf_text.py <pdf>", file=sys.stderr)
        return 2
    with fitz.open(sys.argv[1]) as doc:
        pages = [page.get_text() for page in doc]
        payload = {"pageCount": doc.page_count, "pages": pages}
    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
