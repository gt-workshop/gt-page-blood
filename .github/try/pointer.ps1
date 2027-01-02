# What the pointer looks like now, on top of what hands.ps1 can do: `pointer 'FILE'` says it and draws it on white and on black.
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Collections.Generic; using System.Drawing; using System.Runtime.InteropServices; using System.Security.Cryptography; using System.Text;
public static class Pointer {
  [StructLayout(LayoutKind.Sequential)] struct Info { public int Size, Flags; public IntPtr Cursor; public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct Icon { public int IsIcon, X, Y; public IntPtr Mask, Color; }
  [StructLayout(LayoutKind.Sequential)] struct Bits { public int Type, Width, Height, Row; public short Planes, Depth; public IntPtr At; }
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref Info i);
  [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr c, out Icon i);
  [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr dc, int x, int y, IntPtr c, int w, int h, uint step, IntPtr brush, uint how);
  [DllImport("user32.dll")] static extern IntPtr LoadCursorW(IntPtr of, IntPtr name);
  [DllImport("gdi32.dll")] static extern int GetObjectW(IntPtr o, int size, out Bits b);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [StructLayout(LayoutKind.Sequential)] struct Keys { public int Size, Flags, Most, Until, Control, R1, R2; }
  [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
  [DllImport("user32.dll")] static extern bool SystemParametersInfoW(uint what, uint size, ref Keys k, uint how);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint process);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool on);
  [DllImport("user32.dll")] static extern IntPtr GetCursor();
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  // Windows shows no pointer on a computer without a mouse, unless the keys of the number pad move it.
  public static string Begin() { Keys k = new Keys(); k.Size = Marshal.SizeOf(typeof(Keys)); k.Flags = 1 | 2; k.Most = 40; k.Until = 3000; return "mouse keys: " + SystemParametersInfoW(0x37, (uint)k.Size, ref k, 0); }
  // What the thread of the window below the pointer has chosen, whether or not anybody sees it.
  static IntPtr Chosen() {
    Point p; GetCursorPos(out p); uint process, mine = GetCurrentThreadId(), its = GetWindowThreadProcessId(WindowFromPoint(p), out process);
    if (!AttachThreadInput(mine, its, true)) return (IntPtr)(-1);
    IntPtr c = GetCursor(); AttachThreadInput(mine, its, false); return c;
  }
  static readonly Dictionary<int, string> Known = new Dictionary<int, string> { { 32512, "arrow" }, { 32513, "text" }, { 32514, "wait" }, { 32515, "cross" }, { 32644, "left-right" }, { 32645, "up-down" }, { 32646, "all ways" }, { 32648, "forbidden" }, { 32649, "hand" }, { 32650, "starting" } };
  public static string Now(string file) {
    Info i = new Info(); i.Size = Marshal.SizeOf(typeof(Info));
    if (!GetCursorInfo(ref i)) return "can't be asked: " + Marshal.GetLastWin32Error();
    string seen = i.Flags == 1 ? "" : " (flags " + i.Flags + ")";
    if (i.Flags == 2) { i.Cursor = Chosen(); if (i.Cursor == (IntPtr)(-1)) return "can't be asked"; }
    if (i.Cursor == IntPtr.Zero) return "none" + seen;
    string name = "of its own";
    foreach (KeyValuePair<int, string> one in Known) if (LoadCursorW(IntPtr.Zero, (IntPtr)one.Key) == i.Cursor) name = one.Value;
    Icon icon; if (!GetIconInfo(i.Cursor, out icon)) return name + ", no picture (" + i.Flags + ")";
    Bits b; GetObjectW(icon.Color != IntPtr.Zero ? icon.Color : icon.Mask, Marshal.SizeOf(typeof(Bits)), out b);
    int width = b.Width, height = icon.Color != IntPtr.Zero ? b.Height : b.Height / 2;
    string hash;
    using (Bitmap to = new Bitmap(width * 2, height)) {
      using (Graphics g = Graphics.FromImage(to)) {
        g.FillRectangle(Brushes.White, 0, 0, width, height); g.FillRectangle(Brushes.Black, width, 0, width, height);
        IntPtr dc = g.GetHdc(); DrawIconEx(dc, 0, 0, i.Cursor, 0, 0, 0, IntPtr.Zero, 3); DrawIconEx(dc, width, 0, i.Cursor, 0, 0, 0, IntPtr.Zero, 3); g.ReleaseHdc(dc);
      }
      StringBuilder all = new StringBuilder();
      for (int y = 0; y < height; y++) for (int x = 0; x < width * 2; x++) all.Append((to.GetPixel(x, y).ToArgb() & 0xffffff).ToString("x6"));
      hash = BitConverter.ToString(SHA1.Create().ComputeHash(Encoding.ASCII.GetBytes(all.ToString()))).Replace("-", "").Substring(0, 10).ToLower();
      to.Save(file);
    }
    DeleteObject(icon.Mask); if (icon.Color != IntPtr.Zero) DeleteObject(icon.Color);
    return name + " " + width + "x" + height + " points at " + icon.X + "," + icon.Y + " " + hash + seen;
  }
}
'@
Add-Type -Name Keys -Namespace Own -ReferencedAssemblies System.Drawing -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint how, UIntPtr extra);
[DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr w);
[DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr w, out System.Drawing.Rectangle r);
[DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr w, ref System.Drawing.Point p);
'@
[Pointer]::Begin()
function pointer($file) { [Pointer]::Now($file) }
function place($w) { $r = New-Object System.Drawing.Rectangle; [Own.Keys]::GetClientRect([IntPtr]$w, [ref]$r) | Out-Null; $p = New-Object System.Drawing.Point 0, 0; [Own.Keys]::ClientToScreen([IntPtr]$w, [ref]$p) | Out-Null; "$($p.X) $($p.Y) $($r.Width) $($r.Height) $([Own.Keys]::GetDpiForWindow([IntPtr]$w))" }
