#!/usr/bin/env bash
# Rebuilds the USB camera library's native code with one fix, and drops the result
# into the app so it replaces the copy that ships inside the library.
#
# Why: the library asks a camera for its "maximum" settings and then insists the
# camera's answer fits inside them. The Ninyoon trichoscope gives no maximum, so
# every attempt to start its video was refused ("could not negotiate, err=-51").
# The fix accepts what the camera says, and logs both sides.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../app/src/main/jniLibs"
NDK="${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-${ANDROID_NDK:-}}}"
[ -n "$NDK" ] && [ -x "$NDK/ndk-build" ] || { echo "No Android NDK found"; exit 1; }
SRC="$(mktemp -d)"
git clone -q --depth 1 --branch 1.0.13 https://github.com/shiyinghan/UVCAndroid "$SRC"
JNI="$SRC/libuvccamera/src/main/jni"
python3 "$HERE/patch.py" "$JNI"
cd "$JNI"
"$NDK/ndk-build" NDK_PROJECT_PATH=. APP_BUILD_SCRIPT=Android.mk NDK_APPLICATION_MK=Application.mk APP_ABI="arm64-v8a armeabi-v7a" APP_PLATFORM=android-21 -j4 > "$SRC/build.log" 2>&1 || { tail -60 "$SRC/build.log"; exit 1; }
rm -rf "$OUT"; mkdir -p "$OUT"
cp -r libs/arm64-v8a libs/armeabi-v7a "$OUT/"
find "$OUT" -name '*.so' | sort
