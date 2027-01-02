# Uses GNOME as somebody in front of it would. Each word is an order, in one run of the program:
#   at:X,Y  click  menu  press  release  double  fingers:X,Y,TIMES  wheel:AXIS,NOTCHES  key:NAME  type:TEXT  look:FILE  sleep:MS  eval:SCRIPT
import sys, time
import gi
gi.require_version('Gio', '2.0')
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
def call(name, path, what, method, args=None, answer=None):
    return bus.call_sync(name, path, what, method, args, answer, Gio.DBusCallFlags.NONE, 15000, None)
REMOTE = 'org.gnome.Mutter.RemoteDesktop'
session = None
def remote(method, args=None):
    global session
    if session is None:
        session = call(REMOTE, '/org/gnome/Mutter/RemoteDesktop', REMOTE, 'CreateSession').unpack()[0]
        call(REMOTE, session, REMOTE + '.Session', 'Start')
        time.sleep(0.3)
    call(REMOTE, session, REMOTE + '.Session', method, args)
KEYS = {'Escape': 0xff1b, 'Return': 0xff0d, 'Super': 0xffeb, 'F11': 0xffc8, 'End': 0xff57, 'Home': 0xff50, 'Control': 0xffe3, 'Alt': 0xffe9, 'F4': 0xffc1, 'Tab': 0xff09, 'Down': 0xff54, 'Right': 0xff53, 'Left': 0xff51, 'Up': 0xff52, 'F10': 0xffc7, 'space': 0x20}
def press(names):
    codes = [KEYS.get(n) or ord(n) for n in names.split('+')]
    for code in codes: remote('NotifyKeyboardKeysym', GLib.Variant('(ub)', (code, True))); time.sleep(0.02)
    for code in reversed(codes): remote('NotifyKeyboardKeysym', GLib.Variant('(ub)', (code, False))); time.sleep(0.02)
def button(is_down, which=0x110): remote('NotifyPointerButton', GLib.Variant('(ib)', (which, is_down))); time.sleep(0.05)
FINISH, WHEEL, FINGER = 1, 2, 4

for word in sys.argv[1:]:
    name, _, rest = word.partition(':')
    if name == 'at':
        x, y = map(float, rest.split(','))
        remote('NotifyPointerMotionRelative', GLib.Variant('(dd)', (-5000.0, -5000.0)))
        remote('NotifyPointerMotionRelative', GLib.Variant('(dd)', (x, y)))
    elif name in ('click', 'double'):
        for _ in range(2 if name == 'double' else 1): button(True); button(False)
    elif name == 'menu': button(True, 0x111); button(False, 0x111)
    elif name == 'press': button(True)
    elif name == 'release': button(False)
    elif name == 'fingers':
        x, y, times = rest.split(',')
        for _ in range(int(times)):
            remote('NotifyPointerAxis', GLib.Variant('(ddu)', (float(x), float(y), FINGER))); time.sleep(0.016)
        remote('NotifyPointerAxis', GLib.Variant('(ddu)', (0.0, 0.0, FINGER | FINISH)))
    elif name == 'wheel':
        axis, notches = map(int, rest.split(','))
        for _ in range(abs(notches)):
            remote('NotifyPointerAxisDiscrete', GLib.Variant('(ui)', (axis, 1 if notches > 0 else -1))); time.sleep(0.04)
    elif name == 'key': press(rest)
    elif name == 'type':
        for letter in rest: press(letter)
    elif name == 'look':
        print('look', call('org.gnome.Shell.Screenshot', '/org/gnome/Shell/Screenshot', 'org.gnome.Shell.Screenshot', 'Screenshot', GLib.Variant('(bbs)', (True, False, rest))).unpack())
    elif name == 'sleep': time.sleep(float(rest) / 1000)
    elif name == 'eval':
        print(call('org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell', 'Eval', GLib.Variant('(s)', (rest,))).unpack())
    else: sys.exit(f'what is {word}?')
    time.sleep(0.03)
