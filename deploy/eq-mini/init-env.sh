#!/bin/sh
# 배포 호스트에서 한 번 실행해 무작위 비밀값으로 .env(chmod 600)를 만든다. 값은 출력하지 않는다.
set -eu
cd "$(dirname "$0")"
if [ -e .env ]; then
  echo '.env가 이미 있습니다. 덮어쓰지 않습니다.' >&2
  exit 1
fi
umask 077
gen() { od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
cat > .env <<EOF
POSTGRES_PASSWORD=$(gen)
NAKAMA_SERVER_KEY=$(gen)
NAKAMA_SESSION_KEY=$(gen)
NAKAMA_REFRESH_KEY=$(gen)
NAKAMA_HTTP_KEY=$(gen)
NAKAMA_CONSOLE_PASSWORD=$(gen)
NAKAMA_CONSOLE_SIGNING_KEY=$(gen)
EOF
chmod 600 .env
echo '.env 생성 완료 (chmod 600)'
