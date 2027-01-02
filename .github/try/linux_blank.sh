#!/bin/bash
# linux_blank.sh NAME=PROGRAM..: each of them in turns under X11, with a window manager and without one.
out=$RUNNER_TEMP/pictures; mkdir -p "$out"; here=$(dirname "$(realpath "$0")")
cc -O2 "$here/blank_x11.c" -o "$RUNNER_TEMP/blank_x11" -lX11 || exit 1
export LIBGL_ALWAYS_SOFTWARE=1; unset WAYLAND_DISPLAY
Xvfb :8 -screen 0 1600x1000x24 > "$out/shell.txt" 2>&1 & export DISPLAY=:8; sleep 1
for desk in openbox none; do
  [ $desk = openbox ] && { openbox > /dev/null 2>&1 & manager=$!; sleep 1; } || { kill $manager; sleep 1; }
  for round in 0 1 2 3 4 5 6; do for one in "$@"; do
    name=${one%%=*}; program=${one#*=}; folder=/tmp/folder-$name; [ $round = 0 ] && rm -rf "$folder"
    more=; [ "$name" = original ] && more=--no-sandbox
    echo "$desk $name $round: $("$RUNNER_TEMP/blank_x11" "$out/$desk-$name-$round.png" "$program" "--user-data-dir=$folder" $more 2>> "$out/errors.txt")"
  done; done
done
tail -5 "$out/errors.txt"
