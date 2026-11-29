# 重置 Chrome 的 GPU 状态（Windows）
# 用途：当页面提示「WebGL2: false · WebGL1: false」，通常是 Chrome 的 GPU 进程崩过，
#       整个会话的 WebGL 被关闭。本脚本会结束 Chrome 并清理着色器缓存，然后重新打开。
#
# 用法：右键 →「使用 PowerShell 运行」

$ErrorActionPreference = "SilentlyContinue"

Write-Host "1/4 结束 Chrome 进程..." -ForegroundColor Cyan
Get-Process chrome -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

$roots = @(
    "$env:LOCALAPPDATA\Google\Chrome\User Data\ShaderCache",
    "$env:LOCALAPPDATA\Google\Chrome\User Data\GrShaderCache",
    "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\GPUCache"
)

Write-Host "2/4 清理 GPU / 着色器缓存..." -ForegroundColor Cyan
foreach ($p in $roots) {
    if (Test-Path $p) {
        Remove-Item (Join-Path $p "*") -Recurse -Force
        Write-Host "   已清理 $p"
    }
}

Write-Host "3/4 打开测试页..." -ForegroundColor Cyan
Start-Process "https://memoryjay.github.io/cosmic-voyage/"

Write-Host "4/4 完成" -ForegroundColor Green
Write-Host ""
Write-Host "如果页面仍然提示 WebGL 不可用，请继续：" -ForegroundColor Yellow
Write-Host "  - chrome://settings/system 打开「使用硬件加速时可用」"
Write-Host "  - chrome://gpu 查看 WebGL 是否为 Enabled"
Write-Host "  - chrome://flags 把 Override software rendering list 设为 Enabled"
Write-Host ""
Read-Host "按回车退出"
