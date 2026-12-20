"""Run the Kavach demo in one process: API + web UI.

    python app.py                 # http://127.0.0.1:8000
    python app.py --port 9000
    uvicorn kavach.api:app --reload   # development

Set KAVACH_OFFLINE=1 to run with no LLM at all (templates + keyword extractor).
"""
from __future__ import annotations

import argparse
import os

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser(description="Kavach demo server")
    parser.add_argument("--host", default=os.getenv("KAVACH_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("KAVACH_PORT", "8000")))
    parser.add_argument("--reload", action="store_true", help="auto-reload on code changes")
    args = parser.parse_args()
    print("Kavach demo: http://" + args.host + ":" + str(args.port) + "  (Ctrl+C to stop)")
    # Outlast the web proxy's pooled connections: at the 5 s default a reused one can be
    # closed mid-request, which reaches the customer as a 500.
    uvicorn.run("kavach.api:app", host=args.host, port=args.port, reload=args.reload, timeout_keep_alive=75)


if __name__ == "__main__":
    main()
