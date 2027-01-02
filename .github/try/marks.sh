#!/bin/bash
# marks.sh APP: where the time of a start goes on Linux, unseen and seen, and whether waiting for the document pays.
app=$1; program="$app/gt-page"; [ -x "$program" ] || program=$(find "$app" -maxdepth 1 -type f -perm -u+x -size +1M | head -1); export GT_FIRST=1
lscpu | grep "Model name"
table() { awk '/ spawn /{base=$2; print "--"} /GT_TIMES/{printf "%8.1f %s %s\n", $2-base, $3, $4}'; }
echo "== unseen"
env APP="$app" GT_TIMES=1 xvfb-run -a -s "-screen 0 1600x1000x24" node tools/bench/run.mjs --only app --runs 2 2>&1 | grep "GT_TIMES" | awk '/spawn/ { n++ } n == 3 || n == 4' | table | head -120
echo "== seen"
Xvfb :8 -screen 0 1600x1000x24 > /dev/null 2>&1 & export DISPLAY=:8; sleep 1; openbox > /dev/null 2>&1 & sleep 1
for i in 1 2 3; do
  GT_TIMES=1 dbus-run-session -- bash -c "echo \"GT_TIMES \$(node -p 'Number(process.hrtime.bigint()) / 1e6') spawn 0\"; exec timeout 3 '$program' --user-data-dir=/tmp/folder-seen" 2>&1 | grep "GT_TIMES" | table | head -60
done
unset DISPLAY
echo "== in turns"
for i in 1 2 3; do for how in now:GT_PLAIN=plain early:GT_X=1; do
  echo "1 ${how%:*}: $(env APP="$app" ${how#*:} xvfb-run -a -s "-screen 0 1600x1000x24" node tools/bench/run.mjs --only app --runs 5 --json 2>/dev/null | node .github/try/short.mjs)"
done; done
