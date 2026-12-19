# Demo assets

## `kavach-trust-graph-demo.mp4`

The 2:20 Trust Graph cut (1440×900, H.264, 30 fps, 5.5 MB, no audio) — title →
problem → `/graph` (ring inspect, payee hub, replay money flow, filters) → case
focus mode → Trust Operations case file with network evidence → `/judge` →
closing card. Every frame is a real Chrome render of the live app with synthetic
demo data; there is no mock footage.

- `poster.png` — poster frame (payee hub selected, inspector open)
- `recording.json` — scene names, seconds, case id, frame count, output size
- `record_trust_graph.mjs` — the recorder (CDP screencast → frames → ffmpeg)

> Frames (`demo/frames/`) and `demo/record.log` are build artefacts and are
> git-ignored.

## Re-record

```bash
# terminals: FastAPI :8000 + Next.js UI :3000 (production build)
cd web-next && npm run build && npx next start -p 3000 &
cd .. && ./.venv/bin/python app.py --port 8000 &

# record (needs playwright-core at repo root: npm ci, and Chrome)
export PATH=$HOME/.hermes/tools/node-26.12.1-linux-x64/bin:$PATH
KAVACH_CHROME_PATH=/path/to/chrome node demo/record_trust_graph.mjs
```

The script resets + seeds the 6-case portfolio through the API, drives the app
with a visible cursor overlay, and writes the mp4, poster and `recording.json`.
Expected encode time on the 2-core demo box: ~5 min.

## Other demos

- Live: https://kavach-trust-os.vercel.app/graph
- Local: http://localhost:3000 (Trust Operations), `/customer`, `/judge`, `/graph`
- Static fallback UI (no backend): http://127.0.0.1:8000/ops.html
- Voice agent (Pipecat + Whisper + Piper, optional): `python -m voice.server` on :8010
