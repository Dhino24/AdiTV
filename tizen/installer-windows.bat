@echo off
chcp 65001 >nul
rem Installe ADI TV V2 sur la TV Samsung (appli séparée : la V1 reste installée) (mode développeur) avec Tizen Studio.
rem Prérequis : Tizen Studio + extensions « TV Extensions » et « Samsung Certificate Extension »,
rem profil de certificat Samsung nommé ADITV (Certificate Manager), TV en mode développeur.
setlocal
rem Garde-fou : ce dossier doit contenir la V2 (paquet AdItvSmTv2), sinon on réinstallerait la V1.
findstr /c:"AdItvSmTv2" "%~dp0ADITV\config.xml" >nul
if errorlevel 1 (echo Ce dossier contient la V1 d'ADI TV, pas la V2. Dezippez ADITV-Samsung-V2.zip dans un NOUVEAU dossier et lancez l'installateur qui s'y trouve. & pause & exit /b 1)
echo Installation de ADI TV V2 - version 2.3.0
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
set "DEV=%TV%:26101"
"%TZ%\tools\sdb.exe" devices | findstr /b /c:"%DEV%" >nul
if errorlevel 1 (echo TV introuvable : vérifiez le mode développeur et l'adresse IP du PC saisie sur la TV. & pause & exit /b 1)
echo TV connectée : %DEV%
echo 2/3 Création du paquet signé (profil ADITV)...
del /q "%~dp0ADITV\*.wgt" 2>nul
call "%TZ%\tools\ide\bin\tizen.bat" package -t wgt -s ADITV -- "%~dp0ADITV"
if errorlevel 1 (echo Échec de la signature : créez le profil « ADITV » dans Certificate Manager. & pause & exit /b 1)
echo 3/3 Installation sur la TV...
set "WGT="
for %%f in ("%~dp0ADITV\*.wgt") do set "WGT=%%~nxf"
if defined WGT if not "%WGT%"=="ADITV.wgt" (move /y "%~dp0ADITV\%WGT%" "%~dp0ADITV\ADITV.wgt" >nul & set "WGT=ADITV.wgt")
if not defined WGT (echo Paquet .wgt introuvable dans %~dp0ADITV & pause & exit /b 1)
call "%TZ%\tools\ide\bin\tizen.bat" install -n "%WGT%" -s %DEV% -- "%~dp0ADITV"
if errorlevel 1 (echo Échec de l'installation. Envoyez une photo de cette fenêtre. & pause & exit /b 1)
echo.
echo ADI TV V2 est installé : sur la TV, Accueil ^> Applications ^> ADI TV V2.
echo La version 1 (ADI TV) reste installée à côté. Au premier lancement de la V2, reconnectez votre abonnement.
pause
