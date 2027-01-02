#!/bin/bash
# start.sh APP: where the time of a start goes, and how long it is in each way.
set -u
app=$1
how() {
  case $1 in
    now) echo "GT_EAGER=1 GT_ALONE=1 GT_DEFAULTS=1" ;;
    vulkan) echo "GT_EAGER=1 GT_ALONE=1 GT_ONLY_VULKAN=1" ;;
    flags) echo "GT_EAGER=1 GT_ALONE=1" ;;
    together) echo "GT_EAGER=1" ;;
    lazy) echo "GT_X=1" ;;
    first) echo "GT_FIRST=1" ;;
    warm) echo "GT_FIRST=1 GT_WARM=1" ;;
    early) echo "GT_FIRST=1 GT_EARLY=1" ;;
    text) echo "GT_FIRST=1 GT_EARLY=1 GT_TEXT=1" ;;
    wait) echo "GT_FIRST=1 GT_WARM=1 GT_WAIT=1" ;;
  esac
}
for way in first warm early text wait; do
  echo "== $way"
  env APP="$app" GT_TIMES=1 $(how $way) xvfb-run -a -s "-screen 0 1600x1000x24" \
    node tools/bench/run.mjs --only app --runs 2 2>&1 | grep "GT_" | awk '/spawn/ { n++ } n == 3' | head -60
done
lscpu | grep "Model name"
mkdir -p pictures
env APP="$app" GT_SAVE="$PWD/pictures" $(how first) xvfb-run -a -s "-screen 0 1600x1000x24" node tools/bench/run.mjs --only app --runs 1 > /dev/null 2>&1
for i in 1 2 3; do
  for way in now first warm early text; do
    echo "1 $way: $(env APP="$app" $(how $way) xvfb-run -a -s "-screen 0 1600x1000x24" \
      node tools/bench/run.mjs --only app --runs 5 --json | node .github/try/short.mjs)"
  done
done
for i in 1 2; do
  for way in first text; do
    echo "2 $way: $(env APP="$app" $(how $way) xvfb-run -a -s "-screen 0 3200x2000x24" \
      bash -c "echo 'Xft.dpi: 192' | xrdb -merge -; node tools/bench/run.mjs --only app --runs 5 --json" | node .github/try/short.mjs)"
  done
done
