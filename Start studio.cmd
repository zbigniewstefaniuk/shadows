@echo off
rem Starts the Where Your Heart Is studio on this PC only and opens Studio 3 in your browser.
rem Keep this window open while you use the studio; close it to stop.
rem (The older studio v2 is still at http://127.0.0.1:8771/studio.html)
cd /d "%~dp0"
start "" http://127.0.0.1:8771/studio3/dist/index.html
python -I "%~dp0tools\studio_server.py" "%~dp0." "%~dp0frames" "%~dp0assets\track.wav" 8771