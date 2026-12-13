#!/usr/bin/env bash
# 服务端 API 端到端自测：每种语言跑一遍 + 仅编译 + stdin + 鉴权。
set -uo pipefail
BASE="http://127.0.0.1:8003"
TOKEN=$(grep -o 'CODEBOX_TOKEN=.*' /etc/systemd/system/codebox.service | cut -d= -f2)

req() { # method path json
  curl -s -X "$1" "$BASE$2" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "$3"
}

echo "== 未授权 =="
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE/api/run" -H 'Content-Type: application/json' -d '{"language":"python","code":"print(1)"}'

echo "== python =="
req POST /api/run '{"language":"python","code":"print(\"你好，世界\")\nname=input()\nprint(\"你好\",name)","stdin":"应急食品"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","stdout","stderr","timedOut")})'

echo "== c =="
req POST /api/run '{"language":"c","code":"#include <stdio.h>\nint main(void){int a,b;scanf(\"%d %d\",&a,&b);printf(\"和=%d\\n\",a+b);return 0;}","stdin":"3 5"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","stdout","stderr","stage")})'

echo "== cpp =="
req POST /api/run '{"language":"cpp","code":"#include <iostream>\nint main(){std::cout<<\"cpp ok\"<<std::endl;return 0;}"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","stdout","stderr")})'

echo "== javascript =="
req POST /api/run '{"language":"javascript","code":"console.log(\"node ok\", 6*7)"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","stdout","stderr")})'

echo "== java =="
req POST /api/run '{"language":"java","code":"public class Main{public static void main(String[] a){System.out.println(\"java ok\");}}"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","stdout","stderr")})'

echo "== 编译错误 =="
req POST /api/run '{"language":"python","code":"print(\"没闭合"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","stderr")})'

echo "== 超时 =="
req POST /api/run '{"language":"c","code":"int main(void){for(;;){}return 0;}"}' | python3 -c 'import sys,json;d=json.load(sys.stdin);print({k:d.get(k) for k in ("ok","exitCode","timedOut","stderr")})'

echo "== 仅编译 c =="
req POST /api/build '{"language":"c","code":"#include <stdio.h>\nint main(void){printf(\"hi\");return 0;}"}' | python3 -c 'import sys,json,base64;d=json.load(sys.stdin);b=d.get("artifactBase64") or "";print({k:d.get(k) for k in ("ok","exitCode","artifactName","artifactMime")}, "bytes=", len(base64.b64decode(b)) if b else 0, "magic=", (base64.b64decode(b)[:4] if b else b""))'

echo "== 仅编译 java =="
req POST /api/build '{"language":"java","code":"public class Main{public static void main(String[] a){}}"}' | python3 -c 'import sys,json,base64;d=json.load(sys.stdin);b=d.get("artifactBase64") or "";print({k:d.get(k) for k in ("ok","exitCode","artifactName","artifactMime")}, "bytes=", len(base64.b64decode(b)) if b else 0)'

echo "== 仅编译 python（应拒绝）=="
req POST /api/build '{"language":"python","code":"print(1)"}' | head -c 200; echo
