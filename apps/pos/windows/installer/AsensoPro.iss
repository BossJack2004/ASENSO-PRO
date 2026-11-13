; AsensoPro — Point of Sale & Business Management Platform
; Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
; Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.
;
; Windows installer. Built by scripts/stage-releases.mjs:
;   ISCC /DAppVersion=0.2.0 /DSourceDir=<Release folder> /DOutputDir=<out> AsensoPro.iss
;
; Installs for the current user (no administrator prompt) into
; %LOCALAPPDATA%\Programs\AsensoPro. Sales data is kept separately in %APPDATA%,
; so updating or uninstalling never deletes it.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\build\windows\x64\runner\Release"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\build\installer"
#endif

[Setup]
AppId={{8336FA60-D92E-40D5-9C90-E25C80830EF3}
AppName=AsensoPro POS
AppVersion={#AppVersion}
AppVerName=AsensoPro POS {#AppVersion}
AppPublisher=Precodes IT Solutions
AppPublisherURL=https://asensopro.com
AppSupportURL=https://asensopro.com/#contact
AppUpdatesURL=https://asensopro.com/downloads
AppCopyright=Copyright (C) 2026 Precodes IT Solutions
VersionInfoVersion={#AppVersion}
VersionInfoCompany=Precodes IT Solutions
VersionInfoDescription=AsensoPro POS Setup
DefaultDirName={autopf}\AsensoPro
DefaultGroupName=AsensoPro
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=AsensoPro-Setup-x64-v{#AppVersion}
SetupIconFile=..\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\AsensoPro.exe
UninstallDisplayName=AsensoPro POS
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\AsensoPro POS"; Filename: "{app}\AsensoPro.exe"; WorkingDir: "{app}"
Name: "{group}\Uninstall AsensoPro POS"; Filename: "{uninstallexe}"
Name: "{autodesktop}\AsensoPro POS"; Filename: "{app}\AsensoPro.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\AsensoPro.exe"; Description: "Open AsensoPro POS now"; Flags: nowait postinstall skipifsilent

[Messages]
FinishedLabel=AsensoPro POS is installed. Open it from the Start menu or the desktop shortcut. Your sales are saved in your Windows user profile and are kept when you update.
