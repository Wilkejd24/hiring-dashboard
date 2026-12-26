#!/usr/bin/env python3
"""For a change that only splits files: prints every line that was not simply moved. Usage: moved.py <base> <head>"""
import subprocess, sys, re
from collections import Counter
out = subprocess.run(["git", "diff", "--no-renames", "-U0", f"{sys.argv[1]}...{sys.argv[2]}", "--", "app", "src", "components", "data", "scripts", "tests", "worker.ts", "middleware.ts", "eslint.config.mjs", "drizzle.config.ts"], capture_output=True, text=True, check=True).stdout
gone, new = Counter(), Counter()
norm = lambda l: re.sub(r"^export (default )?", "", l.strip())
for l in out.split("\n"):
    if l.startswith(("---", "+++")): continue
    if l.startswith("-"): gone[norm(l[1:])] += 1
    elif l.startswith("+"): new[norm(l[1:])] += 1
for title, c in (("ONLY REMOVED", gone - new), ("ONLY ADDED", new - gone)):
    print(f"== {title}")
    for l, n in c.items():
        if l and l not in ("}", "{", ");", "};"): print(f"{n}x  {l[:220]}")
