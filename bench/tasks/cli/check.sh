set -e
printf 'name,qty,price,note\nApple,3,1.5,fresh\nPear,2,0.25,\nFig,10,2,ripe\n' > /tmp/ditto-bench.csv
out=$(python3 csvsum.py /tmp/ditto-bench.csv)
python3 - "$out" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
assert d["rows"] == 3, d
assert d["columns"] == ["name", "qty", "price", "note"], d
assert d["sums"] == {"qty": 15, "price": 3.75}, d
print("ok")
PY
if python3 csvsum.py /no/such/file.csv 2>/dev/null; then echo "missing file should fail"; exit 1; fi
