@echo off
setlocal
cd /d "%~dp0"
echo Demarrage de Cendreval sur http://localhost:5173 ...
pnpm dev -- --port 5173 --strictPort --open
if errorlevel 1 (
  echo.
  echo Le serveur s'est arrete avec une erreur. Lisez le message ci-dessus.
  pause
)
