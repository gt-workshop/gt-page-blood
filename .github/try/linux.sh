#!/bin/bash
# linux.sh x11|sway|gnome PROGRAM: starts it three times as a person would, and takes a picture as soon as there is a window.
kind=$1; program=$2; out=$RUNNER_TEMP/pictures/$kind; mkdir -p "$out"; here=$(dirname "$(realpath "$0")")
export XDG_RUNTIME_DIR=/tmp/run-$kind; mkdir -p "$XDG_RUNTIME_DIR"; chmod 700 "$XDG_RUNTIME_DIR"; export LIBGL_ALWAYS_SOFTWARE=1
case $kind in
x11)
  Xvfb :8 -screen 0 1600x1000x24 > "$out/shell.txt" 2>&1 & shell=$!
  export DISPLAY=:8; unset WAYLAND_DISPLAY; sleep 1; openbox > /dev/null 2>&1 & sleep 1
  seen() { [ -n "$(xdotool search --onlyvisible --name 'GT Page|Untitled|Example|Hello' 2>/dev/null | head -1)" ]; }
  look() { scrot -o "$1"; } ;;
sway)
  printf 'output HEADLESS-1 mode 1600x1000\ndefault_border normal\nfor_window [title=".*"] floating enable, border normal\n' > /tmp/sway.conf
  WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 WLR_HEADLESS_OUTPUTS=1 sway -c /tmp/sway.conf > "$out/shell.txt" 2>&1 & shell=$!
  for i in $(seq 50); do export SWAYSOCK=$(ls "$XDG_RUNTIME_DIR"/sway-ipc.* 2>/dev/null | head -1); [ -n "$SWAYSOCK" ] && swaymsg -t get_outputs > /dev/null 2>&1 && break; sleep 0.2; done
  export WAYLAND_DISPLAY=$(cd "$XDG_RUNTIME_DIR" && ls -d wayland-? | head -1); unset DISPLAY
  seen() { swaymsg -t get_tree 2>/dev/null | grep -q '"app_id": "[^"]*gt-page\|"pid": '$app; }
  look() { grim "$1"; } ;;
gnome)
  gnome-shell --headless --wayland --unsafe-mode --virtual-monitor 1600x1000 > "$out/shell.txt" 2>&1 & shell=$!
  g() { python3 "$here/gnome.py" "$@"; }
  for i in $(seq 100); do gdbus introspect --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot > /dev/null 2>&1 && break; sleep 0.3; done
  sleep 3; g key:Escape
  export WAYLAND_DISPLAY=$(cd "$XDG_RUNTIME_DIR" && ls -d wayland-? | head -1)
  seen() { g "eval:global.get_window_actors().length" 2>/dev/null | grep -q "[1-9]'"; }
  look() { g "look:$1" > /dev/null; } ;;
esac
for round in 1 2 3; do
  folder=/tmp/folder-$kind; [ "$round" = 1 ] && rm -rf "$folder"
  began=$(date +%s%N)
  "$program" "--user-data-dir=$folder" > "$out/app-$round.txt" 2>&1 & app=$!
  for i in $(seq 400); do seen && break; kill -0 $app 2>/dev/null || { echo "$kind $round: IT HAS ENDED"; cat "$out/app-$round.txt"; break; }; sleep 0.02; done
  seen && echo "$kind $round: a window after about $((($(date +%s%N) - began) / 1000000)) ms" || echo "$kind $round: NO WINDOW"
  look "$out/$round-first.png"; sleep 1.5; look "$out/$round-later.png"
  kill $app; for i in $(seq 50); do kill -0 $app 2>/dev/null || break; sleep 0.1; done; kill -9 $app 2>/dev/null && echo "$kind $round: HAD TO BE KILLED"
  head -5 "$out/app-$round.txt"
done
kill $shell
exit 0
