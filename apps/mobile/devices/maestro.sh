#!/bin/bash
# 화면을 눌러 주는 도구(Maestro)를 받는다. 정해 둔 판인지 확인하고 푼다
set -euo pipefail
curl -fsSL --retry 3 -o /tmp/maestro.zip "https://github.com/mobile-dev-inc/maestro/releases/download/cli-${MAESTRO_VERSION}/maestro.zip"
echo "${MAESTRO_SHA256}  /tmp/maestro.zip" | shasum -a 256 -c -
unzip -q /tmp/maestro.zip -d "$HOME"
echo "$HOME/maestro/bin" >> "$GITHUB_PATH"
