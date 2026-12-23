#!/bin/sh
# Builds the effects helper into src/effects/helper.
# Needs gcc, gcc-mingw-w64-i686 and OpenGL headers. PICO-8 for Windows is 32-bit, so the DLL is too.
set -e
cd "$(dirname "$0")"
out=../src/effects/helper
mkdir -p "$out"
i686-w64-mingw32-gcc -O2 -Wall -Wno-unused-function -Wno-unused-value -shared -static-libgcc -s -o "$out/p8fx.dll" p8fx.c -lopengl32
gcc -O2 -Wall -Wno-unused-function -Wno-unused-value -fPIC -shared -fvisibility=hidden -s -o "$out/libp8fx.so" p8fx.c -lGL -ldl -lm
