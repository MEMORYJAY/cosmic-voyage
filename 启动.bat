@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

title 漫游宇宙 · 本地预览
echo.
echo   ============================================
echo      漫游宇宙 · 太阳系 3D 交互
echo   ============================================
echo.

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (
  where py >nul 2>nul && set "PY=py -3"
)
if not defined PY (
  if exist "%LocalAppData%\Programs\Python\Python312\python.exe" set "PY=%LocalAppData%\Programs\Python\Python312\python.exe"
)
if not defined PY (
  if exist "%LocalAppData%\Programs\Python\Python311\python.exe" set "PY=%LocalAppData%\Programs\Python\Python311\python.exe"
)

set "PORT=8770"
set "URL=http://127.0.0.1:%PORT%/index.html"

if defined PY (
  echo   [1/2] 本地服务器: %URL%
  echo   [2/2] 正在打开浏览器 ...
  start "" cmd /c "timeout /t 2 >nul & start %URL%"
  echo.
  echo   关闭此窗口即可停止服务器。
  %PY% -m http.server %PORT% --bind 127.0.0.1
) else (
  echo   未找到 Python，改为打开单文件版（无需服务器）。
  start "" "dist\宇宙漫游-单文件版.html"
  echo   已打开 dist\宇宙漫游-单文件版.html
  timeout /t 3 >nul
)
