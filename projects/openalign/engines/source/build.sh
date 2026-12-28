#!/bin/bash
# Builds the programs in engines/ from the sources in this folder. They are not changed in any way.
# Needs Emscripten (https://emscripten.org): run "source emsdk_env.sh" first, then
#     ./build.sh            in this folder; the result is written to build/out
set -e
cd "$(dirname "$0")"; HERE=$PWD; SRC=$HERE/build/src; OUT=$HERE/build/out; mkdir -p "$OUT"
for x in clustalo:clustal-omega-1.2.4.tar.gz clustalw:clustalw-2.1.tar.gz fasttree:fasttree-2.1.11.tar.xz argtable:argtable2-13-src.tar.gz; do
  mkdir -p "$SRC/${x%%:*}"; tar xf "$HERE/${x##*:}" -C "$SRC/${x%%:*}"; done
build() {
WHAT=$1
LINK="-O3 -sMODULARIZE=1 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4GB -sINVOKE_RUN=0 -sEXIT_RUNTIME=1 -sFORCE_FILESYSTEM=1 -sSTACK_SIZE=8MB -sEXPORTED_RUNTIME_METHODS=FS,callMain -sENVIRONMENT=worker,node"
if [ $WHAT = fasttree ]; then
  emcc -DUSE_DOUBLE "-ffile-prefix-map=$SRC/=" $LINK -sEXPORT_NAME=createFastTree -o "$OUT/fasttree.js" $SRC/fasttree/FastTree-2.1.11/fasttree.c -lm
elif [ $WHAT = clustalw ]; then
  cd $SRC/clustalw/clustalw-2.1
  [ -f Makefile ] || emconfigure ./configure --host=i686-pc-linux-gnu CXXFLAGS="-O3 -std=c++14 -fexceptions -w -include string -include cstdlib" LDFLAGS="-fexceptions" >cfg.log 2>&1
  emmake make -j8 >make.log 2>&1
  em++ -fexceptions $LINK -sEXPORT_NAME=createClustalW -o "$OUT/clustalw.js" $(find src -name '*.o')
elif [ $WHAT = clustalo ]; then
  A=$SRC/argtable/argtable2-13/src; P=$SRC/argtable/out; mkdir -p $P
  for f in arg_date arg_dbl arg_end arg_file arg_int arg_lit arg_rem arg_rex arg_str argtable2 getopt getopt1; do
    [ -f $A/$f.c ] && emcc -O3 -w -DHAVE_STDLIB_H -DHAVE_STRING_H -DSTDC_HEADERS -DHAVE_GETOPT_H -Wno-implicit-function-declaration -I$A -c $A/$f.c -o $P/$f.o; done
  emar rcs $P/libargtable2.a $P/*.o; cp $A/argtable2.h $P/
  cd $SRC/clustalo/clustal-omega-1.2.4
  [ -f Makefile ] || emconfigure ./configure --host=i686-pc-linux-gnu --without-openmp CFLAGS="-O3 -w -I$P -Wno-implicit-function-declaration -Wno-incompatible-function-pointer-types" CXXFLAGS="-O3 -std=c++14 -fexceptions -w -I$P" LDFLAGS="-L$P -fexceptions" >cfg.log 2>&1
  emmake make -j8 >make.log 2>&1
  em++ -fexceptions $LINK -sEXPORT_NAME=createClustalO -o "$OUT/clustalo.js" $(find src -name '*.o' -path '*' | grep -v 'libclustalo_la\|/.libs/\|api-test') $P/libargtable2.a
fi
}
for w in fasttree clustalw clustalo; do ( build $w ); done; ls -l "$OUT"
