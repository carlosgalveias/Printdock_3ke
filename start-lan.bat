@echo off
REM PrintDock - serve the PWA on this machine's LAN over HTTP.
REM The phone must be on this Wi-Fi (same LAN as the printer 192.168.1.101)
REM for the "Import from Ender 3 KE" to reach the printer.
cd /d G:\Work\FillamentCalc
node server.js
