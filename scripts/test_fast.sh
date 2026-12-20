#!/usr/bin/env bash
# The whole offline test suite, split into three independent shards that run side by side.
# Each shard gets its own temporary databases from tests/conftest.py.   bash scripts/test_fast.sh
cd "$(dirname "$0")/.." || exit 1
PY=.venv/Scripts/python.exe; [ -x "$PY" ] || PY=.venv/bin/python; [ -x "$PY" ] || PY=python
export KAVACH_OFFLINE=1 PYTHONIOENCODING=utf-8
OUT=$(mktemp -d)
slow="tests/test_v2_control.py tests/test_refinement.py"
ops="tests/test_ops_v2.py tests/test_cases.py tests/test_batch_async.py"
rest=$(ls tests/test_*.py | grep -v -F -f <(printf '%s\n' $slow $ops))
n=0; pids=()
for shard in "$slow" "$ops" "$rest"; do
  n=$((n+1)); "$PY" -m pytest -q -p no:cacheprovider $shard > "$OUT/$n.txt" 2>&1 & pids+=($!)
done
fail=0
for i in 0 1 2; do
  if wait "${pids[$i]}"; then tail -1 "$OUT/$((i+1)).txt"; else fail=1; tail -70 "$OUT/$((i+1)).txt"; fi
done
rm -rf "$OUT"; exit $fail
