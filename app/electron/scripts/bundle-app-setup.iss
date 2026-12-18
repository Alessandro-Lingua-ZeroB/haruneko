; Inno Setup script for the Windows installer of the Electron client.
; Use `npm run bundle:setup` (see bundle-app-setup.mjs) instead of compiling this script directly,
; it prepares the application directory which is packaged here.

#ifndef AppVersion
  #define AppVersion "10.0.0-beta"
#endif
#define AppName "HakuNeko"
#define Resources SourcePath + "..\..\res\win32"
#define Bundle SourcePath + "..\bundle"
#define Source Bundle + "\HakuNeko-win32-x64"

[Setup]
AppId={{6B1E7C1A-2E4D-4C8B-9F3A-48A1D0C5E7B2}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=HakuNeko
AppPublisherURL=https://github.com/manga-download/haruneko
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#Bundle}
OutputBaseFilename=HakuNeko-{#AppVersion}-setup-x64
SetupIconFile={#Resources}\app.ico
WizardImageFile={#Resources}\WizModernImage.bmp
WizardSmallImageFile={#Resources}\WizModernSmallImage.bmp
UninstallDisplayIcon={app}\hakuneko.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"
Name: "german"; MessagesFile: "compiler:Languages\German.isl"
Name: "french"; MessagesFile: "compiler:Languages\French.isl"
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\hakuneko.exe"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\hakuneko.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\hakuneko.exe"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
