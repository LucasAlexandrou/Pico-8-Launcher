@echo off
rem Builds the controller helper with the C# compiler that comes with Windows.
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /optimize /target:exe /out:"%~dp0..\src\effects\helper\padwatch.exe" "%~dp0padwatch.cs"
