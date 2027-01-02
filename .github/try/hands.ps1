# Does what it is told on the screen of Windows, line by line, as somebody with a mouse and a keyboard would.
# It counts in the pixels of the screen, however large everything is.
Add-Type -Name Sharp -Namespace Own -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr how);'
[Own.Sharp]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class Hand {
  [StructLayout(LayoutKind.Sequential)] public struct Box { public int L, T, R, B; public override string ToString() { return L + " " + T + " " + (R - L) + " " + (B - T); } }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint how, int x, int y, int data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Box b);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int how);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder to, int size);
  public static string Front() { var s = new StringBuilder(300); IntPtr w = GetForegroundWindow(); GetWindowText(w, s, 300); Box b; GetWindowRect(w, out b); return w + " [" + s + "] " + b; }
  public static void Point(int x, int y) { SetCursorPos(x, y); Thread.Sleep(60); }
  public static void Press(uint down) { mouse_event(down, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(down * 2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(60); }
  public static void Click(int x, int y) { Point(x - 3, y); Point(x, y); Press(2); }
  public static void Menu(int x, int y) { Point(x - 3, y); Point(x, y); Press(8); }
  public static void Hold(int x, int y) { Point(x, y); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(80); }
  public static void Pull(int x, int y, int toX, int toY, int steps) { for (int i = 1; i <= steps; i++) { SetCursorPos(x + (toX - x) * i / steps, y + (toY - y) * i / steps); Thread.Sleep(16); } }
  public static void Release() { mouse_event(4, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(80); }
  public static void Wheel(int by) { mouse_event(0x800, 0, 0, by, UIntPtr.Zero); Thread.Sleep(60); }
}
'@
function keys($what) { [System.Windows.Forms.SendKeys]::SendWait($what); Start-Sleep -Milliseconds 60 }
function picture($file) {
  $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $i = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $g.Dispose()
  $i.Save($file); $i.Dispose()
}
function window() { $p = Get-Process 'GT Page' -ErrorAction Ignore | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($p) { "$($p.Id) $($p.MainWindowHandle)" } }
[Console]::Out.WriteLine('<<ready>>')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try { Invoke-Expression $line | Out-String -Stream | ForEach-Object { [Console]::Out.WriteLine($_) } } catch { [Console]::Out.WriteLine("NOT DONE: $_") }
  [Console]::Out.WriteLine('<<ready>>')
}
