#!/bin/bash
# PrintDock APK build — reuses the proven forklens toolchain.
set -e
export JAVA_HOME='G:\Work\forklens\tmp\jdk17_extract\jdk-17.0.9+9'
export ANDROID_HOME='C:\Users\carlo\AppData\Local\Android\sdk'
export ANDROID_SDK_ROOT='C:\Users\carlo\AppData\Local\Android\sdk'
cd /g/Work/FillamentCalc/apk
GRADLE='/c/Users/carlo/.gradle/wrapper/dists/gradle-8.6-all/3mbtmo166bl6vumsh5k2lkq5h/gradle-8.6/bin/gradle.bat'
"$GRADLE" --no-daemon --console=plain assembleDebug
echo "BUILD_DONE"
