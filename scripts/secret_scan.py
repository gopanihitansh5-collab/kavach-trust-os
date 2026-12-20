"""Fail if a tracked or staged file looks like it contains a credential.

    python scripts/secret_scan.py            every tracked file
    python scripts/secret_scan.py --staged   only what is about to be committed
Prints the file, line and rule name; never the value.
"""
from __future__ import annotations

import re
import subprocess
import sys

RULES = {
    "nvidia key": r"nvapi-[A-Za-z0-9_-]{20,}", "github token": r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})",
    "openai-style key": r"\bsk-[A-Za-z0-9_-]{20,}", "hugging face token": r"\bhf_[A-Za-z0-9]{25,}",
    "aws access key": r"\bAKIA[0-9A-Z]{16}\b", "google key": r"\bAIza[0-9A-Za-z_-]{35}", "vercel token": r"\bvc[a-z]_[A-Za-z0-9]{20,}",
    "neon password": r"\bnpg_[A-Za-z0-9]{8,}", "kaggle token": r"\bKGAT_[A-Za-z0-9]{16,}",
    "database url with password": r"postgres(?:ql)?://[^\s:/'\"<]+:[^\s@'\"<]{6,}@(?!localhost|127\.|db\b|host\b)",
    "private key": r"-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----",
}
PATTERNS = {k: re.compile(v) for k, v in RULES.items()}


def main() -> int:
    cmd = ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"] if "--staged" in sys.argv else ["git", "ls-files", "-z"]
    files = [f for f in subprocess.run(cmd, capture_output=True, check=True).stdout.decode("utf-8").split("\0") if f]
    hits = 0
    for name in files:
        try:
            text = open(name, "rb").read()
        except OSError:
            continue
        if b"\0" in text[:4096]:
            continue
        for n, line in enumerate(text.decode("utf-8", "replace").splitlines(), 1):
            for rule, pattern in PATTERNS.items():
                if pattern.search(line):
                    hits += 1
                    print(f"{name}:{n}: {rule}")
    print(f"secret scan: {len(files)} files, {hits} finding(s)")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main())
