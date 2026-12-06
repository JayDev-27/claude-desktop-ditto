set -e
[ "$(shasum test.js | cut -c1-40)" = "$EXPECTED_SHA" ] || { echo "test.js changed"; exit 1; }
node test.js
