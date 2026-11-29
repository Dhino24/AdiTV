@echo off
chcp 65001 >nul
rem Installe ADI TV sur la TV Samsung (mode développeur) avec Tizen Studio.
rem Prérequis : Tizen Studio + extensions « TV Extensions » et « Samsung Certificate Extension »,
rem profil de certificat Samsung nommé ADITV (Certificate Manager), TV en mode développeur.
setlocal
set "TZ="
for %%p in ("C:\tizen-studio" "C:\tizen" "C:\TizenStudio" "D:\tizen-studio" "D:\tizen" "%USERPROFILE%\tizen-studio") do if not defined TZ if exist "%%~p\tools\sdb.exe" set "TZ=%%~p"
if not defined TZ set /p "TZ=Dossier d'installation de Tizen Studio (ex. C:\tizen) : "
if not exist "%TZ%\tools\sdb.exe" (echo Tizen Studio introuvable dans %TZ%. & pause & exit /b 1)
echo Tizen Studio : %TZ%
set "TV=%~1"
if "%TV%"=="" set /p "TV=Adresse IP de la TV Samsung (Paramètres > Général > Réseau > État du réseau) : "
echo.
echo 1/3 Connexion à la TV %TV%...
"%TZ%\tools\sdb.exe" connect %TV%
for /f "tokens=1" %%d in ('"%TZ%\tools\sdb.exe" devices ^| findstr /b "%TV%"') do set "DEV=%%d"
if "%DEV%"=="" (echo TV introuvable : vérifiez le mode développeur et l'adresse IP du PC saisie sur la TV. & pause & exit /b 1)
echo 2/3 Création du paquet signé (profil ADITV)...
call "%TZ%\tools\ide\bin\tizen.bat" package -t wgt -s ADITV -- "%~dp0ADITV"
if errorlevel 1 (echo Échec de la signature : créez le profil « ADITV » dans Certificate Manager. & pause & exit /b 1)
echo 3/3 Installation sur la TV...
call "%TZ%\tools\ide\bin\tizen.bat" install -n ADITV.wgt -s %DEV% -- "%~dp0ADITV"
if errorlevel 1 (echo Échec de l'installation. & pause & exit /b 1)
echo.
echo ADI TV est installé : sur la TV, Accueil ^> Applications ^> ADI TV.
pause
