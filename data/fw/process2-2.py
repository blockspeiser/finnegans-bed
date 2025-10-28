#!/usr/bin/env python3
"""
Replace page numbers that appear alone on their own line (259–307)
with (number + 1) followed by " UP".

Usage:
  python process_pages.py input.txt output.txt

Optional (in-place):
  python process_pages.py --in-place input.txt
"""

import argparse
import io
import os
import re
import sys
from typing import Iterable

PAGE_MIN = 259
PAGE_MAX = 307
LINE_RE = re.compile(r'^\s*(\d{1,4})\s*$')  # number alone on the line (allows spaces)

def transform_lines(lines: Iterable[str]) -> Iterable[str]:
    for line in lines:
        m = LINE_RE.match(line)
        if m:
            try:
                n = int(m.group(1))
            except ValueError:
                yield line
                continue
            if PAGE_MIN <= n <= PAGE_MAX:
                # Preserve original newline style
                newline = ""
                if line.endswith("\r\n"):
                    newline = "\r\n"
                elif line.endswith("\n"):
                    newline = "\n"
                yield f"{n + 1} UP{newline}"
                continue
        yield line

def main():
    ap = argparse.ArgumentParser(description="Replace page numbers 259–307 with (n+1) + ' UP'.")
    ap.add_argument("input", help="Path to input text file")
    ap.add_argument("output", nargs="?", help="Path to output text file (omit if using --in-place)")
    ap.add_argument("--in-place", action="store_true", help="Modify the input file in place")
    args = ap.parse_args()

    if args.in_place and args.output:
        ap.error("Do not provide an output path when using --in-place.")
    if not args.in_place and not args.output:
        ap.error("Provide an output path or use --in-place.")

    # Read with universal newline handling; preserve encoding as UTF-8
    with io.open(args.input, "r", encoding="utf-8", newline="") as f:
        content = f.readlines()

    transformed = list(transform_lines(content))

    if args.in_place:
        tmp_path = args.input + ".tmp"
        with io.open(tmp_path, "w", encoding="utf-8", newline="") as f:
            f.writelines(transformed)
        os.replace(tmp_path, args.input)
    else:
        with io.open(args.output, "w", encoding="utf-8", newline="") as f:
            f.writelines(transformed)

if __name__ == "__main__":
    main()