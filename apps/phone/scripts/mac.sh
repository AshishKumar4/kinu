#!/usr/bin/env bash
# Builds the installed shell on the Mac, from the sources on this PC. Only the native side needs this: what the app shows
# and does reaches the phone over the air (scripts/phone-publish.ts).
#   mac.sh prepare             once: Bun and CocoaPods on the Mac
#   mac.sh sync                copy the sources, install the packages and pods
#   mac.sh simulator           build for the simulator, start it there, save a picture to build/simulator.png
#   mac.sh phone               build for the iPhone, signed with the owner's Apple account
#   mac.sh install             put that build on the iPhone the Mac can reach, and start it
set -euo pipefail
cd "$(dirname "$0")/.."
mac=${KINU_MAC:?name the Mac that builds the app, as ssh knows it}
at='kinu-build/apps/phone'
device=${DEVICE:-Kinu}
# The Mac's network drops requests: a step that fetches is tried again.
remote='set -o pipefail; again() { for n in 1 2 3 4 5 6; do "$@" && return; sleep $((n * 5)); done; return 1; }; export PATH=$HOME/kinu-build/bun/bin:/opt/homebrew/bin:$PATH LANG=en_US.UTF-8 EXPO_NO_TELEMETRY=1 NODE_ENV=production; '
run() { ssh -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=8 "$mac" "$remote$1"; }

sync() {
  bunx expo prebuild --platform ios --no-install --clean >/dev/null
  # The scanner every install runs through stands where the app's bunfig.toml looks for it.
  run "mkdir -p $at kinu-build/scripts" && scp -q ../../scripts/security-scanner.bundle.js "$mac:kinu-build/scripts/"
  rsync -az --delete --partial --exclude node_modules --exclude ios/Pods --exclude ios/Podfile.lock --exclude ios/build --exclude .expo --exclude build/types ./ "$mac:$at/"
  run "cd $at && again bun install --frozen-lockfile --ignore-scripts 2>&1 | tail -1 && cd ios && again pod install 2>&1 | tail -6"
}

build() { run "cd $at/ios && xcodebuild -workspace Kinu.xcworkspace -scheme Kinu -configuration Release -derivedDataPath \$HOME/kinu-build/derived $1 -quiet build 2>&1 | grep -vE 'warning:|note:|^\$' | tail -40"; }

case ${1:-} in
prepare)
  run 'mkdir -p kinu-build/bun/bin && cd kinu-build && { [ -x bun/bin/bun ] || { curl -fsSL -o bun.zip https://github.com/oven-sh/bun/releases/download/bun-v1.4.3/bun-darwin-aarch64.zip && unzip -qo bun.zip && mv bun-darwin-aarch64/bun bun/bin/ && ln -sf bun bun/bin/bunx && rm -r bun.zip bun-darwin-aarch64; }; } && bun --version
    command -v pod >/dev/null || HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALLED_DEPENDENTS_CHECK=1 HOMEBREW_NO_INSTALL_UPGRADE=1 brew install -q cocoapods 2>&1 | tail -3; pod --version
    xcrun simctl list devices | grep -q " Kinu (" || xcrun simctl create Kinu "iPhone 18 Pro Max"'
  ;;
sync) sync ;;
simulator)
  sync
  build "-destination 'platform=iOS Simulator,name=$device' ARCHS=arm64 CODE_SIGNING_ALLOWED=NO"
  run "xcrun simctl boot '$device' 2>/dev/null; xcrun simctl bootstatus '$device' >/dev/null
    xcrun simctl ui '$device' appearance ${2:-dark}
    xcrun simctl install '$device' kinu-build/derived/Build/Products/Release-iphonesimulator/Kinu.app
    xcrun simctl launch --terminate-running-process '$device' run.kinu.app && sleep 6 && xcrun simctl io '$device' screenshot kinu-build/simulator.png 2>/dev/null"
  mkdir -p build && scp -q "$mac:kinu-build/simulator.png" build/simulator.png
  ;;
phone)
  sync
  team=$(run 'security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject' | sed -n 's/.*OU *= *\([A-Z0-9]*\).*/\1/p')
  [ -n "$team" ] || { echo 'No signing certificate on the Mac: Xcode > Settings > Accounts > Manage Certificates'; exit 1; }
  # Xcode asks Apple for a profile only with the owner's login, which it can read while the Mac's screen is unlocked. A
  # profile it already holds signs without one, for the 7 days it lasts.
  run 'ioreg -n Root -d1' | grep -q '"IOConsoleLocked" = No' && fresh=-allowProvisioningUpdates || fresh=
  build "-destination 'generic/platform=iOS' $fresh DEVELOPMENT_TEAM=$team CODE_SIGN_STYLE=Automatic"
  echo 'Built for the iPhone.'
  ;;
install)
  phone=$(run 'xcrun devicectl list devices --hide-headers 2>/dev/null' | grep physical | grep -v unavailable | grep -oE '[0-9A-F]{8}-[0-9A-F]{16}' | head -1)
  [ -n "$phone" ] || { echo 'The Mac reaches no iPhone: unlock it, on the same Wi-Fi.'; exit 1; }
  run "xcrun devicectl device install app --device $phone kinu-build/derived/Build/Products/Release-iphoneos/Kinu.app >/dev/null"
  # A locked iPhone takes an app and opens none.
  run "xcrun devicectl device process launch --terminate-existing --device $phone run.kinu.app >/dev/null 2>&1" && echo 'Installed and started.' || echo 'Installed. Unlock the iPhone to open it.'
  bun scripts/shell.ts keep
  ;;
*) sed -n '2,9p' "$0"; exit 2 ;;
esac
