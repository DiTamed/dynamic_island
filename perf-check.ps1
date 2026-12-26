# Do CPU va RAM cua Dynamic Island (ke ca cac tien trinh WebView2 con).
# Chay khi app dang mo:   .\perf-check.ps1 -Label "idle" -Seconds 30
param(
  [int]$Seconds = 30,
  [string]$Label = "do",
  [string]$Name = "dynamic-island"
)
$ErrorActionPreference = "Stop"
$cores = [Environment]::ProcessorCount

function Get-TreeIds([int]$rootId) {
  $all = Get-CimInstance Win32_Process
  $ids = New-Object System.Collections.ArrayList
  [void]$ids.Add($rootId)
  for ($i = 0; $i -lt $ids.Count; $i++) {
    $parent = $ids[$i]
    foreach ($c in ($all | Where-Object { $_.ParentProcessId -eq $parent })) { [void]$ids.Add([int]$c.ProcessId) }
  }
  return $ids
}

function Take-Snap($ids) {
  $h = @{}
  foreach ($id in $ids) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p) { $h[$id] = [pscustomobject]@{ Name = $p.ProcessName; Cpu = $p.TotalProcessorTime.TotalSeconds; MemMB = [math]::Round($p.WorkingSet64 / 1MB, 1) } }
  }
  return $h
}

$root = Get-Process -Name $Name -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $root) { throw "Khong thay tien trinh '$Name'. Hay mo ung dung truoc." }

$ids = Get-TreeIds $root.Id
$a = Take-Snap $ids
$t0 = Get-Date
Write-Host "Dang do '$Label' trong $Seconds giay... (dung thao tac gi khac)"
Start-Sleep -Seconds $Seconds
$b = Take-Snap $ids
$elapsed = ((Get-Date) - $t0).TotalSeconds

$rows = foreach ($id in $b.Keys) {
  $cpu0 = 0
  if ($a.ContainsKey($id)) { $cpu0 = $a[$id].Cpu }
  [pscustomobject]@{
    Process = "$($b[$id].Name) ($id)"
    CPU_pct = [math]::Round((($b[$id].Cpu - $cpu0) / $elapsed / $cores) * 100, 2)
    RAM_MB  = $b[$id].MemMB
  }
}
$rows | Sort-Object RAM_MB -Descending | Format-Table -AutoSize
$totCpu = [math]::Round(($rows | Measure-Object CPU_pct -Sum).Sum, 2)
$totMem = [math]::Round(($rows | Measure-Object RAM_MB -Sum).Sum, 1)
$cnt = @($rows).Count
Write-Host "[$Label] TONG: CPU $totCpu % (tren $cores luong) | RAM $totMem MB | $cnt tien trinh"