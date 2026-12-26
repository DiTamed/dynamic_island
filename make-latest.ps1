# Tạo latest.json từ kết quả build. Chạy ở thư mục gốc dự án, SAU KHI "npm run tauri build" (đã đặt khóa ký).
# Dùng:  .\make-latest.ps1 "Ghi chú phát hành"
param([string]$Notes = "")

$conf  = Get-Content "src-tauri\tauri.conf.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$ver   = $conf.version
if (-not $Notes) { $Notes = "Phiên bản $ver" }

$remote = (git remote get-url origin).Trim()
if ($remote -notmatch 'github\.com[:/](?<owner>[^/]+)/(?<repo>[^/]+?)(\.git)?$') {
  throw "Không đọc được repo GitHub từ: $remote"
}
$owner = $Matches['owner']; $repo = $Matches['repo']

$dir = "src-tauri\target\release\bundle\nsis"
$exe = Get-ChildItem $dir -Filter "*_${ver}_x64-setup.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { throw "Không thấy file *_${ver}_x64-setup.exe trong $dir. Đã đổi version và build chưa?" }

$sigFile = "$($exe.FullName).sig"
if (-not (Test-Path $sigFile)) { throw "Không thấy $sigFile. Khi build phải đặt TAURI_SIGNING_PRIVATE_KEY và createUpdaterArtifacts: true." }
$sig = (Get-Content $sigFile -Raw).Trim()

$url = "https://github.com/$owner/$repo/releases/download/v$ver/" + [uri]::EscapeDataString($exe.Name)

$obj = [ordered]@{
  version  = $ver
  notes    = $Notes
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{ signature = $sig; url = $url }
  }
}
$json = $obj | ConvertTo-Json -Depth 5

# Ghi UTF-8 không BOM (BOM làm Tauri đọc JSON lỗi)
$out = Join-Path (Get-Location) "latest.json"
[System.IO.File]::WriteAllText($out, $json, (New-Object System.Text.UTF8Encoding $false))

Write-Host "Đã tạo latest.json cho v$ver"
Write-Host "File cài : $($exe.FullName)"
Write-Host "URL      : $url"
Write-Host ""
Write-Host "Đăng lên GitHub:"
Write-Host "  gh release create v$ver `"$($exe.FullName)`" latest.json --title `"v$ver`" --notes `"$Notes`""
