@echo off
rem ALS serverlarini Claude'siz ishga tushiradi: API (8010) va Expo (8082).
cd /d "%~dp0"
set IP=
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4" ^| findstr /c:"192.168."') do if not defined IP set IP=%%a
if not defined IP (
  echo Wi-Fi manzili topilmadi. Kompyuterni Wi-Fi ga ulang.
  pause
  exit /b 1
)
set IP=%IP: =%
netstat -ano | findstr LISTENING | findstr ":8010 " >nul || start "ALS API" /min cmd /k "cd backend && .venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8010"
echo Telefonda Expo Go ichida oching: exp://%IP%:8082
netstat -ano | findstr LISTENING | findstr ":8082 " >nul && (echo Expo allaqachon ishlayapti. & pause & exit /b 0)
set REACT_NATIVE_PACKAGER_HOSTNAME=%IP%
cd mobile
npx expo start --port 8082 --lan
pause
