#!/bin/bash
# mac.sh NAME=PROGRAM..: starts each of them in turns, in a new folder and again in the same one.
set -u
here=$(dirname "$0"); out=$RUNNER_TEMP/pictures; mkdir -p "$out"
clang -O2 -fobjc-arc -framework Cocoa "$here/watch.m" -o "$RUNNER_TEMP/watch" || exit 1
for round in $(seq 0 9); do
  for one in "$@"; do
    name=${one%%=*}; program=${one#*=}; folder=$(mktemp -d)/"GT Page"
    for kind in first again; do
      pictures="$out/$name-$kind-$round"
      ms=$("$RUNNER_TEMP/watch" "$pictures" "$program" "--user-data-dir=$folder" 2>> "$out/errors.txt")
      # The first round warms everything up and takes pictures.
      [ "$round" = 0 ] || echo "$name $kind $ms" >> "$out/times.txt"
    done
  done
done
sort "$out/times.txt" | awk '{ k = $1 " " $2; n[k]++; v[k, n[k]] = $3 + 0 } END { for (k in n) { m = n[k]; for (i = 1; i <= m; i++) a[i] = v[k, i]; for (i = 2; i <= m; i++) { x = a[i]; j = i - 1; while (j > 0 && a[j] > x) { a[j + 1] = a[j]; j-- } a[j + 1] = x } printf "%-18s %7.1f ms   %.1f to %.1f in %d\n", k, a[int((m + 1) / 2)], a[1], a[m], m } }' | sort
head -20 "$out/errors.txt"
