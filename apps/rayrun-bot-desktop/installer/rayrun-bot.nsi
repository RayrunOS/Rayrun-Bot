; Rayrun Bot S3 unsigned NSIS prototype.
;
; Build from apps/rayrun-bot-desktop/installer with build.mjs. NSIS 3 supplies
; SOURCE, OUT and APPVERSION. This packages an existing portable directory; it
; does not download, sign, or modify the user's data.
;
; Per-user install: no elevation, files under %LOCALAPPDATA%\Programs\RayrunBot.
; Uninstall stops the cloud computers used by this app's bots (stop only, never
; destroy) and preserves %LOCALAPPDATA%\RayrunBot (managed DSH home, vault,
; sessions).

Unicode true
!include "MUI2.nsh"

!ifndef SOURCE
  !error "SOURCE is required (portable app directory)."
!endif
!ifndef SOURCEGLOB
  !error "SOURCEGLOB is required (source path plus *.*)."
!endif
!ifndef OUT
  !error "OUT is required (installer output path)."
!endif
!ifndef APPVERSION
  !define APPVERSION "0.0.0-spike"
!endif
!ifndef COMPRESSOR
  !define COMPRESSOR lzma
!endif
!ifndef APPICON
  !error "APPICON is required (Rayrun icon .ico path)."
!endif

Name "Rayrun Bot"
OutFile "${OUT}"
Icon "${APPICON}"
UninstallIcon "${APPICON}"
InstallDir "$LOCALAPPDATA\Programs\RayrunBot"
InstallDirRegKey HKCU "Software\RayrunBot" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID ${COMPRESSOR}
ShowInstDetails show
ShowUninstDetails show
BrandingText "Rayrun Bot (unsigned prototype)"

!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\RayrunBot"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Rayrun Bot" SecInstall
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  ; The portable directory already contains Electron, resources/app,
  ; resources/dsh and the pinned plugin tarballs.
  File /r "${SOURCEGLOB}"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\RayrunBot" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "Rayrun Bot"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\resources\app\icon.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Rayrun"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1

  CreateDirectory "$SMPROGRAMS\Rayrun Bot"
  CreateShortcut "$SMPROGRAMS\Rayrun Bot\Rayrun Bot.lnk" "$INSTDIR\Rayrun Bot.exe" "" "$INSTDIR\resources\app\icon.ico" 0
  CreateShortcut "$DESKTOP\Rayrun Bot.lnk" "$INSTDIR\Rayrun Bot.exe" "" "$INSTDIR\resources\app\icon.ico" 0
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ; Stop only. The app's hidden cleanup mode stops Running cloud computers
  ; used by this app's bots and has its own 120s timeout. Never destroy.
  ExecWait '"$INSTDIR\Rayrun Bot.exe" --uninstall-cleanup'

  Delete "$DESKTOP\Rayrun Bot.lnk"
  Delete "$SMPROGRAMS\Rayrun Bot\Rayrun Bot.lnk"
  RMDir "$SMPROGRAMS\Rayrun Bot"
  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\RayrunBot"

  ; Preserve %LOCALAPPDATA%\RayrunBot: managed DSH home, token vault and
  ; sessions. A purge is a separate, explicit action, not part of uninstall.
  RMDir /r "$INSTDIR"
SectionEnd
