# Phát hành tự động: nâng version -> build có ký -> tạo latest.json -> commit/tag/push -> tạo GitHub Release.
# Chạy ở thư mục gốc dự án:
#   .\release.ps1 -Version 0.3.1 -Notes "Sửa lỗi ..."
# Tùy chọn: -KeyPath ".keys\dynamic-island.key"  -Yes (bỏ qua câu hỏi xác nhận)  -SkipBuild (dùng lại bản build có sẵn)
param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Notes = "",
  [string]$KeyPath = ".keys\dynamic-island.key",
  [switch]$Yes,
  [switch]$SkipBuild
)
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding $false

function Run([string]$what, [scriptblock]$cmd) {
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "Lỗi ở bước: $what (mã $LASTEXITCODE)" }
}
function Step([string]$t) { Write-Host "`n=== $t ===" -ForegroundColor Cyan }

# ---------- Kiểm tra trước ----------
Step "Kiểm tra"
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version phải dạng 1.2.3, bạn nhập: $Version" }
if (-not (Test-Path "src-tauri\tauri.conf.json")) { throw "Hãy chạy script ở thư mục gốc dự án (có src-tauri)." }
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "Chưa cài GitHub CLI (gh). Cài và chạy 'gh auth login' trước." }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw "Chưa có git." }
if (-not (Test-Path $KeyPath)) { throw "Không thấy khóa ký: $KeyPath" }

$conf = Get-Content "src-tauri\tauri.conf.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$old = $conf.version
if ([version]$Version -le [version]$old) { throw "Version mới ($Version) phải lớn hơn bản hiện tại ($old)." }

# Chỉ cho phép phát hành khi mọi thay đổi khác đã được commit, để bản build khớp với code trên Git
$dirty = git status --porcelain | Where-Object { $_ -notmatch 'latest\.json' }
if ($dirty) {
  Write-Host ($dirty -join "`n")
  throw "Còn thay đổi chưa commit (ở trên). Hãy commit hoặc bỏ chúng trước khi phát hành."
}

$remote = (git remote get-url origin).Trim()
if ($remote -notmatch 'github\.com[:/](?<owner>[^/]+)/(?<repo>[^/]+?)(\.git)?$') { throw "Không đọc được repo GitHub từ: $remote" }
$owner = $Matches['owner']; $repo = $Matches['repo']
$tag = "v$Version"
if (git tag --list $tag) { throw "Tag $tag đã tồn tại." }
if (-not $Notes) { $Notes = "Phiên bản $Version" }

Write-Host "Repo     : $owner/$repo"
Write-Host "Version  : $old -> $Version"
Write-Host "Ghi chú  : $Notes"
if (-not $Yes) {
  $a = Read-Host "Tiếp tục build và PHÁT HÀNH công khai? (gõ yes để đồng ý)"
  if ($a -ne "yes") { Write-Host "Đã hủy."; exit 0 }
}

# ---------- Mật khẩu khóa ký ----------
if ($null -eq $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
  $sec = Read-Host "Mật khẩu khóa ký (để trống nếu không đặt)" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content $KeyPath -Raw

# ---------- Nâng version ----------
Step "Nâng version lên $Version"
function ReplaceFirst([string]$path, [string]$pattern, [string]$replacement) {
  $text = [IO.File]::ReadAllText((Resolve-Path $path), $utf8)
  $re = New-Object System.Text.RegularExpressions.Regex($pattern, 'Multiline')
  if (-not $re.IsMatch($text)) { throw "Không tìm thấy dòng version trong $path" }
  [IO.File]::WriteAllText((Resolve-Path $path), $re.Replace($text, $replacement, 1), $utf8)
}
ReplaceFirst "src-tauri\tauri.conf.json" '"version"\s*:\s*"[^"]*"' "`"version`": `"$Version`""
ReplaceFirst "src-tauri\Cargo.toml" '^version\s*=\s*"[^"]*"' "version = `"$Version`""
Run "npm version" { npm version $Version --no-git-tag-version --allow-same-version | Out-Null }

# ---------- Build ----------
if (-not $SkipBuild) {
  Step "Build (có ký)"
  Run "npm run tauri build" { npm run tauri build }
}

# ---------- latest.json ----------
Step "Tạo latest.json"
$dir = "src-tauri\target\release\bundle"
$exe = Get-ChildItem "$dir\nsis" -Filter "*_${Version}_x64-setup.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exe) { throw "Không thấy file *_${Version}_x64-setup.exe trong $dir\nsis" }
$sigFile = "$($exe.FullName).sig"
if (-not (Test-Path $sigFile)) { throw "Không thấy $sigFile (kiểm tra khóa ký và createUpdaterArtifacts)." }
$sig = (Get-Content $sigFile -Raw).Trim()
$url = "https://github.com/$owner/$repo/releases/download/$tag/" + [uri]::EscapeDataString($exe.Name)
$obj = [ordered]@{
  version  = $Version
  notes    = $Notes
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{ "windows-x86_64" = [ordered]@{ signature = $sig; url = $url } }
}
$latest = Join-Path (Get-Location) "latest.json"
[IO.File]::WriteAllText($latest, ($obj | ConvertTo-Json -Depth 5), $utf8)

$assets = @($exe.FullName, $latest)
$msi = Get-ChildItem "$dir\msi" -Filter "*_${Version}_x64*.msi" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($msi) { $assets += $msi.FullName }

# ---------- Git + Release ----------
Step "Commit, tag, push"
Run "git add" { git add src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock package.json package-lock.json }
Run "git commit" { git commit -m "Release $tag" }
Run "git tag" { git tag $tag }
Run "git push" { git push }
Run "git push tag" { git push origin $tag }

Step "Tạo GitHub Release"
# Ghi chú đi qua file UTF-8 để tiếng Việt không bị lỗi font trong PowerShell 5.1
$notesFile = Join-Path (Get-Location) "release-notes.tmp.md"
[IO.File]::WriteAllText($notesFile, $Notes, $utf8)
try {
  Run "gh release create" { gh release create $tag @assets --title $tag --notes-file $notesFile }
} finally {
  Remove-Item $notesFile -ErrorAction SilentlyContinue
}

# Xóa khóa khỏi môi trường của phiên PowerShell này
Remove-Item Env:\TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue
Remove-Item Env:\TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue

Write-Host "`nXong! https://github.com/$owner/$repo/releases/tag/$tag" -ForegroundColor Green