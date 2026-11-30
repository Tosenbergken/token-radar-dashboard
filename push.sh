#!/bin/bash
TOKEN=$(python3 -c "import json;print(json.load(open('/workspace/makefun/github.json'))['github_token'])")
BR=main
REPO=Tosenbergken/token-radar-dashboard
SHA=$(curl -s -H "Authorization: Bearer $TOKEN" https://api.github.com/repos/$REPO/branches/$BR | python3 -c "import json,sys;print(json.load(sys.stdin)['commit']['sha'])")
push_file() {
  local path="$1" localfile="$2"
  local b64=$(base64 -w0 "$localfile")
  local existing=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOKEN" "https://api.github.com/repos/$REPO/contents/$path?ref=$BR")
  local body="{\"message\":\"update $path\",\"branch\":\"$BR\",\"content\":\"$b64\""
  if [ "$existing" = "200" ]; then
    local fsha=$(curl -s -H "Authorization: Bearer $TOKEN" "https://api.github.com/repos/$REPO/contents/$path?ref=$BR" | python3 -c "import json,sys;print(json.load(sys.stdin)['sha'])")
    body="$body,\"sha\":\"$fsha\""
  fi
  body="$body}"
  echo "$body" > /tmp/pushbody.json
  local out=$(curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" -d @/tmp/pushbody.json "https://api.github.com/repos/$REPO/contents/$path")
  echo "$path: $(echo "$out" | python3 -c "import json,sys;d=json.load(sys.stdin);print('OK',d['commit']['sha'][:8]) if 'commit' in d else print('ERR',d.get('message'))")"
}
push_file main.ts main.ts
push_file lib/model.ts lib/model.ts
push_file vendor/makefun-board.ts vendor/makefun-board.ts
push_file dashboard/index.html dashboard/index.html
push_file dashboard/app.css dashboard/app.css
push_file dashboard/app.js dashboard/app.js
push_file README.md README.md
push_file LICENSE LICENSE
push_file .makefun/owner.json .makefun/owner.json
push_file input/snapshot.json input/snapshot.json
push_file screenshots/1-board.png screenshots/1-board.png
push_file screenshots/2-detail.png screenshots/2-detail.png
push_file screenshots/3-filtered.png screenshots/3-filtered.png
echo "branch head was $SHA"
