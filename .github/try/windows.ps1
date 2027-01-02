# windows.ps1 PROGRAM: starts it as a person would, and takes a picture as soon as there is a window.
param($program)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Look {
  delegate bool Each(IntPtr window, IntPtr more);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr more);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, int[] rect);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  public static string Of(uint process) {
    string found = null;
    EnumWindows((window, more) => {
      uint own; GetWindowThreadProcessId(window, out own);
      var r = new int[4]; GetWindowRect(window, r);
      if (own == process && IsWindowVisible(window) && r[2] - r[0] > 300) { found = (r[2] - r[0]) + "x" + (r[3] - r[1]) + (window == GetForegroundWindow() ? " in front" : ""); return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
$out = "$env:RUNNER_TEMP\pictures"; New-Item -ItemType Directory -Force $out | Out-Null
function Look($name) {
  $all = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $picture = New-Object System.Drawing.Bitmap $all.Width, $all.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen($all.Location, [System.Drawing.Point]::Empty, $all.Size)
  $picture.Save("$out\$name.png")
}
$folder = "$env:RUNNER_TEMP\folder"
foreach ($round in 0..5) {
  if ($round -le 1) { Remove-Item -Recurse -Force $folder -ErrorAction SilentlyContinue }
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $app = Start-Process $program -ArgumentList "--user-data-dir=$folder" -PassThru
  $seen = $null
  while (-not $seen -and $watch.ElapsedMilliseconds -lt 20000 -and -not $app.HasExited) { $seen = [Look]::Of($app.Id) }
  $took = $watch.ElapsedMilliseconds
  Look "$round-first"; Start-Sleep 1; Look "$round-later"
  "${round}: $took ms, $seen, later $([Look]::Of($app.Id))"
  $app.CloseMainWindow() | Out-Null
  if (-not $app.WaitForExit(5000)) { "${round}: HAD TO BE KILLED"; $app.Kill() }
}
