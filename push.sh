#!/bin/bash
TOKEN=$(python3 -c "import json;print(json.load(open('/workspace/makefun/github.json'))['github_token'])")
BR=main
# get current sha of branch
SHA=$(curl -s -H "Authorization: Bearer $TOKEN" https://api.github.com/repos/Tosenbergken/token-radar-dashboard/branches/$BR | python3 -c "import json,sys;print(json.load(sys.stdin)['commit']['sha'])")
push_file() {
  local path="$1" localfile="$2"
  local b64=$(base64 -w0 "$localfile")
  # check if file exists
  local existing=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOKEN" "https://api.github.com/repos/Tosenbergken/token-radar-dashboard/contents/$path?ref=$BR")
  local body="{\"message\":\"add $path\",\"branch\":\"$BR\",\"content\":\"$b64\""
  if [ "$existing" = "200" ]; then
    local fsha=$(curl -s -H "Authorization: Bearer $TOKEN" "https://api.github.com/repos/Tosenbergken/token-radar-dashboard/contents/$path?ref=$BR" | python3 -c "import json,sys;print(json.load(sys.stdin)['sha'])")
    body="$body,\"sha\":\"$fsha\""
  fi
  body="$body}"
  echo "$body" > /tmp/pushbody.json
  local out=$(curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" -d @/tmp/pushbody.json "https://api.github.com/repos/Tosenbergken/token-radar-dashboard/contents/$path")
  echo "$path: $(echo "$out" | python3 -c "import json,sys;d=json.load(sys.stdin);print('OK',d['commit']['sha'][:8]) if 'commit' in d else print(d.get('message'))")"
}
export -f push_file; export TOKEN BR
