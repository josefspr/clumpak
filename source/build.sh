#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:-wasm}
case "$mode" in
 native) cc=gcc; ar=ar; ranlib=ranlib ;;
 wasm) cc=emcc; ar=emar; ranlib=emranlib ;;
 *) echo "Usage: bash build.sh [wasm|native]"; exit 2 ;;
esac
for tool in "$cc" "$ar" "$ranlib" gcc make node; do command -v "$tool" >/dev/null || { echo "Missing $tool"; exit 1; }; done
echo 'b5786897a8a8ca119eb355a5630806a4da72ea84243dba85b19a86f14757b497  mcl-14-137.tar.gz' | sha256sum -c -
out="$PWD/$mode"
mkdir -p "$out"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
tar xzf mcl-14-137.tar.gz -C "$scratch"
cd "$scratch/mcl-14-137"
# Use native configure only to generate Makefiles. Override every compilation tool.
CC=gcc ./configure --disable-dependency-tracking > "$out/configure.log"
flags='-O2 -std=gnu11 -fcommon'
if [[ $mode == wasm ]]; then
  # No native ABI sizes are needed. Use the musl C99 va_copy and standard headers.
  sed -i '/^#define HAVE_MALLOC_H /d' config.h
  flags+=' -Wno-error=incompatible-function-pointer-types -Wno-error=implicit-function-declaration -Wno-error=int-conversion'
fi
build() {
 make -j"${JOBS:-4}" -C "$1" CC="$cc" AR="$ar" RANLIB="$ranlib" CFLAGS="$flags" "${@:2}"
}
for dir in util src/{clew,mcl,gryphon,impala}; do build "$dir"; done
build src/shmcl mcl.o
build src/shmx mcxarray.o mcx{,convert,query,diameter,clcf,erdos,collect,tab,fp,alter}.o
libs=(src/mcl/libmcl.a src/clew/libclew.a src/gryphon/libgryphon.a src/impala/libimpala.a util/libutil.a)
link() {
 local name=$1
 shift
 if [[ $mode == native ]]; then
   gcc -o "$out/$name" "$@" "${libs[@]}" -lm
 else
   emcc -O2 "$@" "${libs[@]}" -lm -o "$out/$name.js" \
    -sMODULARIZE=1 -sEXPORT_NAME="create_${name}" -sALLOW_MEMORY_GROWTH=1 \
    -sSTACK_SIZE=4194304 -sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=0 \
    -sEXPORTED_RUNTIME_METHODS=FS,callMain -sEXPORTED_FUNCTIONS=_main \
    -sENVIRONMENT=web,worker,node
 fi
}
link mcl src/shmcl/mcl.o
link mcxarray src/shmx/mcxarray.o
link mcx src/shmx/mcx{,convert,query,diameter,clcf,erdos,collect,tab,fp,alter}.o
cd "$out/.."
