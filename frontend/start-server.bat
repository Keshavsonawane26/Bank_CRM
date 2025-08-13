@echo off
echo Starting frontend server...
echo.

start /B npx http-server -a localhost -p 5173 --silent

timeout /t 2 /nobreak >nul

echo Frontend server is running at: http://localhost:5173
echo Press any key to stop the server...
echo.
pause >nul

taskkill /f /im node.exe >nul 2>&1
echo Server stopped.
