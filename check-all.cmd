@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "installed=%USERPROFILE%\.libresprite-mcp\app\dist\index.js"
echo Keep LibreSprite running and close other LibreSprite MCP clients.
echo If no sprite is open, this check opens a test tab.
if /i "%~1"=="live" goto liveonly
echo Running checks. Output is recorded in check-all.log ...
call :checks > "check-all.log" 2>&1
set "result=%errorlevel%"
type "check-all.log"
if not "%result%"=="0" echo Check failed. See check-all.log for the last step.
pause
exit /b %result%

:liveonly
call :live > "check-live.log" 2>&1
set "result=%errorlevel%"
type "check-live.log"
exit /b %result%

:checks
echo Started: %date% %time%
node --version || exit /b 1
call npm --version || exit /b 1
echo [1/6] TypeScript
call npm run typecheck || exit /b 1
echo [2/6] Build
call npm run build || exit /b 1
echo [3/6] Tests
call npm test || exit /b 1
echo [4/6] Project MCP over stdio
node scripts/check-mcp.mjs || exit /b 1
echo [5/6] Installed MCP over stdio
node scripts/check-mcp.mjs "%installed%" || exit /b 1
call :live || exit /b 1
echo All checks passed.
exit /b 0

:live
echo [6/6] Installed MCP with LibreSprite - %date% %time%
node scripts/check-mcp.mjs "%installed%" --live --create-test || exit /b 1
exit /b 0
