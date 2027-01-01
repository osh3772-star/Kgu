#!/bin/bash
# 가상 기기에 깔 앱을 만든다. 안드로이드 것은 진짜 휴대폰에도 그대로 깔린다(시험용 서명이라 스토어에는 못 낸다).
set -euo pipefail
cd "$(dirname "$0")/.."
MADE="$PWD/../../made"; mkdir -p "$MADE"
# 웹사이트에 이미 공개된 주소와 공개 키뿐이다
eval "$(node -p 'Object.entries(require("./eas.json").build.base.env).map(([k, v]) => `export ${k}=${JSON.stringify(v)}`).join("\n")')"
pnpm assets
pnpm exec expo prebuild --platform "$1" --no-install --clean

if [ "$1" = android ]; then
  cd android
  ./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a,x86_64
  cp app/build/outputs/apk/release/app-release.apk "$MADE/daehaksaeng-zip.apk"
else
  cd ios
  pod install
  WORKSPACE=$(ls -d ./*.xcworkspace | head -1)
  xcodebuild -workspace "$WORKSPACE" -scheme "$(basename "$WORKSPACE" .xcworkspace)" -configuration Release -sdk iphonesimulator \
    -destination "generic/platform=iOS Simulator" -derivedDataPath build ARCHS=arm64 CODE_SIGNING_ALLOWED=NO -quiet
  # 묶음째로 올리면 실행 권한이 사라져서 하나로 싼다
  tar -czf "$MADE/app.tar.gz" -C "$(dirname "$(ls -d build/Build/Products/Release-iphonesimulator/*.app | head -1)")" "$(basename "$(ls -d build/Build/Products/Release-iphonesimulator/*.app | head -1)")"
fi
ls -la "$MADE"
