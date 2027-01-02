# seen.ps1 PROGRAM: starts it in front of somebody, in each way in turns. Says when its window is there, when something is in it, and how it looks until then.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing, System.Drawing.Common, System.Drawing.Primitives, System.Collections @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Look {
  delegate bool Each(IntPtr window, IntPtr more);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr more);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, int[] rect);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int what, out int value, int size);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, int[] info, uint usage, out IntPtr bits, IntPtr section, uint offset);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr what);
  [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr to, int x, int y, int w, int h, IntPtr from, int x1, int y1, uint how);
  [DllImport("gdi32.dll")] static extern bool GdiFlush();
  const int W = 400, H = 300; static IntPtr screen, memory, bits; static int[] pixels = new int[W * H];
  public static int[] Of(uint process) {
    int[] found = null;
    EnumWindows((window, more) => {
      uint own; GetWindowThreadProcessId(window, out own); if (own != process || !IsWindowVisible(window)) return true;
      int hidden; DwmGetWindowAttribute(window, 14, out hidden, 4); if (hidden != 0) return true;
      var r = new int[4]; GetWindowRect(window, r); if (r[2] - r[0] < 600) return true;
      found = r; return false;
    }, IntPtr.Zero);
    return found;
  }
  // How many colors there are in its upper left part below the title, and the first of them.
  public static int[] Colors(int[] r) {
    if (memory == IntPtr.Zero) { screen = GetDC(IntPtr.Zero); memory = CreateCompatibleDC(screen); var info = new int[11]; info[0] = 40; info[1] = W; info[2] = -H; info[3] = 1 | (32 << 16); SelectObject(memory, CreateDIBSection(memory, info, 0, out bits, IntPtr.Zero, 0)); }
    BitBlt(memory, 0, 0, W, H, screen, r[0] + 20, r[1] + 60, 0x00CC0020); GdiFlush(); Marshal.Copy(bits, pixels, 0, W * H);
    var seen = new HashSet<int>(); for (int i = 0; i < W * H && seen.Count < 8; i += 3) seen.Add(pixels[i] & 0xffffff);
    return new[] { seen.Count, pixels[0] & 0xffffff };
  }
  public static string Start(uint process, System.Diagnostics.Stopwatch watch) {
    int[] r = null; double there = 0, full = 0; int blank = 0, looks = 0, again = 0;
    while (watch.ElapsedMilliseconds < 20000 && full == 0) {
      if (r == null) { r = Of(process); if (r == null) continue; there = watch.Elapsed.TotalMilliseconds; }
      var c = Colors(r); looks++; if (c[0] >= 4) full = watch.Elapsed.TotalMilliseconds; else blank = c[1];
    }
    var end = watch.ElapsedMilliseconds + 800; while (watch.ElapsedMilliseconds < end) { if (r != null && Colors(r)[0] < 4) again++; }
    return String.Format("window {0:0} content {1:0} empty for {2:0} ms (#{3:x6}, looked {4} times), empty again {5} times", there, full, full - there, blank, looks, again);
  }
}
'@

# The same program in each way, in turns. What it says about its times goes to a file of its own.
$program = $args[0]
foreach ($round in 0..10) { foreach ($way in "now", "early") {
  $folder = "$env:RUNNER_TEMP\folder-$way"; if ($round -eq 0) { Remove-Item -Recurse -Force $folder -ErrorAction SilentlyContinue }
  $env:GT_PLAIN = if ($way -eq "now") { "plain" } else { $null }
  $env:GT_TIMES = if ($round -ge 9) { "1" } else { $null }
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $began = [Diagnostics.Stopwatch]::GetTimestamp() * 1000.0 / [Diagnostics.Stopwatch]::Frequency
  $app = Start-Process $program -ArgumentList "--user-data-dir=$folder" -PassThru -RedirectStandardError "$env:RUNNER_TEMP\said-$way-$round.txt"
  "$way ${round}: $([Look]::Start($app.Id, $watch))"
  $app.CloseMainWindow() | Out-Null
  if (-not $app.WaitForExit(5000)) { "$way ${round}: HAD TO BE KILLED"; $app.Kill($true) }
  if ($round -ge 9) { "GT_TIMES {0:0.00} $way-$round-begins 0" -f $began; Get-Content "$env:RUNNER_TEMP\said-$way-$round.txt" | Select-String "GT_TIMES" | Select-Object -First 75 | ForEach-Object { $_.Line }; Get-Content "$folder\*times.txt", "$folder\*\*times.txt" -ErrorAction SilentlyContinue }
} }
