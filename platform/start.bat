@echo off
rem Builds the web app if needed and starts the Bracketline platform on http://localhost:4000
if not exist web\dist\index.html (call npm run build)
npm start
