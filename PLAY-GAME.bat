@echo off
title Kart Chaos - Full Stack Launcher
cd /d "%~dp0"
echo ============================================
echo   KART CHAOS - Full Stack Game Launcher
echo ============================================
echo.
where node >nul 2>nul
if errorlevel 1 goto NONODE
echo [1/3] Node.js found.
echo [2/3] Starting backend server (leaderboard + profile + missions APIs)...
start "Kart Chaos Server - keep this window open" /min cmd /c "node server\server.js"
timeout /t 2 /nobreak >nul
echo [3/3] Opening game in your browser...
start http://localhost:8080
echo.
echo Game is running at http://localhost:8080
echo Loading screen -^> ENTER CITY -^> RUN -^> Arrow keys to play!
echo Keep the minimized server window open while playing.
echo Close that server window when you are done.
echo.
pause
exit /b 0
:NONODE
echo Node.js is not installed, so the backend cannot start.
echo Opening the game directly instead - it still runs fully,
echo with progress saved on this computer (offline mode).
echo For leaderboard sync, install Node.js free from https://nodejs.org
echo and double-click PLAY-GAME.bat again.
echo.
start "" "%~dp0public\index.html"
pause
exit /b 0
