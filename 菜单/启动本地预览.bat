@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  今天吃啥子 · 本地预览
echo  ----------------------------------------
echo  正在启动本地预览服务...
echo  浏览器会自动打开 http://localhost:5173
echo  没有自动打开的话，手动复制这个地址到浏览器。
echo  关闭这个窗口就停止预览。
echo.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:5173"
where py >nul 2>nul
if %errorlevel%==0 (
  py -m http.server 5173 --directory web
) else (
  python -m http.server 5173 --directory web
)
pause
