#!/bin/bash
# PrintDock APK build — reuses the proven forklens toolchain.
#
# PUBLISHES to the repo root as printdock-moonraker.apk. Gradle only writes
# app/build/outputs/apk/debug/app-debug.apk, so without this copy the file at
# the repo root silently stays STALE and you ship yesterday's bundle.
set -e
export JAVA_HOME='G:\Work\forklens\tmp\jdk17_extract\jdk-17.0.9+9'
export ANDROID_HOME='C:\Users\carlo\AppData\Local\Android\sdk'
export ANDROID_SDK_ROOT='C:\Users\carlo\AppData\Local\Android\sdk'
cd /g/Work/FillamentCalc/apk
GRADLE='/c/Users/carlo/.gradle/wrapper/dists/gradle-8.6-all/3mbtmo166bl6vumsh5k2lkq5h/gradle-8.6/bin/gradle.bat'
"$GRADLE" --no-daemon --console=plain assembleDebug

SRC='/g/Work/FillamentCalc/apk/app/build/outputs/apk/debug/app-debug.apk'
DST='/g/Work/FillamentCalc/printdock-moonraker.apk'
[ -f "$SRC" ] || { echo "BUILD_FAILED: no apk at $SRC"; exit 1; }
cp -f "$SRC" "$DST"
echo "PUBLISHED: $DST ($(stat -c %s "$DST") bytes)"
echo "BUILD_DONE"
