@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "installed=%USERPROFILE%\.libresprite-mcp\app\dist\index.js"
call npm run typecheck || goto failed
call npm test || goto failed
call npm run build || goto failed
node scripts/check-mcp.mjs || goto failed
node scripts/check-mcp.mjs "%installed%" || goto failed
echo Keep a test sprite open in LibreSprite and close other LibreSprite MCP clients.
node scripts/check-mcp.mjs "%installed%" --live || goto failed
echo All checks passed.
pause
exit /b 0
:failed
echo Check failed. Read the error above.
pause
exit /b 1
