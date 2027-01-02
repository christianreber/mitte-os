Unicode true
RequestExecutionLevel user
ManifestDPIAware true
ManifestSupportedOS all
Name "Mitte"
Caption "Mitte installieren"
BrandingText "Mitte"
OutFile "Mitte-Installieren.exe"
Icon "symbole\6.ico"
SetCompressor /SOLID lzma
AutoCloseWindow true
ShowInstDetails nevershow
VIProductVersion "${VERSION}"
VIAddVersionKey "ProductName" "Mitte"
VIAddVersionKey "FileDescription" "Mitte installieren"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MITTE"
!include "x64.nsh"
!include "MUI2.nsh"
!define MUI_ICON "symbole\6.ico"
!define MUI_INSTFILESPAGE_SMALLDESC
!define MUI_PAGE_HEADER_TEXT "Mitte wird installiert"
!define MUI_PAGE_HEADER_SUBTEXT "Die passende Version für diesen PC wird eingerichtet."
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_LANGUAGE "German"

Var File
Var Checksum
Section
  ${If} ${IsNativeARM64}
    StrCpy $File "${FILE_ARM64}"
    StrCpy $Checksum "${HASH_ARM64}"
  ${ElseIf} ${IsNativeAMD64}
    StrCpy $File "${FILE_X64}"
    StrCpy $Checksum "${HASH_X64}"
  ${Else}
    MessageBox MB_OK|MB_ICONSTOP "Mitte benötigt Windows für x64 oder ARM64." /SD IDOK
    SetErrorLevel 1
    Quit
  ${EndIf}

  InitPluginsDir
  StrCpy $1 "$PLUGINSDIR\$File"
  search:
  ClearErrors
  ${If} ${FileExists} "$EXEDIR\$File"
    CopyFiles /SILENT "$EXEDIR\$File" "$PLUGINSDIR"
    IfErrors failed
  ${Else}
    !ifdef SOURCE_URL
      DetailPrint "Mitte wird heruntergeladen …"
      INetC::get /SILENT /ENDTIMEOUT 60000 "${SOURCE_URL}/$File" "$1" /END
      Pop $0
      StrCmp $0 "OK" verify failed
    !else
      MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Bitte entpacke den gesamten Testordner. Die Datei $File muss neben diesem Installer liegen." /SD IDCANCEL IDRETRY search
      SetErrorLevel 1
      Quit
    !endif
  ${EndIf}

  verify:
  DetailPrint "Installationspaket wird geprüft …"
  ${StdUtils.HashFile} $0 "SHA2-512" "$1"
  StrCmp $0 $Checksum install
  Delete "$1"
  MessageBox MB_OK|MB_ICONSTOP "Das Installationspaket ist unvollständig oder wurde verändert. Bitte lade es erneut herunter." /SD IDOK
  SetErrorLevel 1
  Quit

  install:
  DetailPrint "Mitte wird für dein Benutzerkonto eingerichtet …"
  ClearErrors
  IfSilent still
  ExecWait '"$1" /S --force-run' $0
  Goto result
  still:
  ExecWait '"$1" /S' $0
  result:
  IfErrors failed
  StrCmp $0 0 done
  failed:
  Delete "$1"
  MessageBox MB_RETRYCANCEL|MB_ICONSTOP "Die Installation ist fehlgeschlagen. Prüfe den Speicherplatz und die Verbindung und versuche es erneut." /SD IDCANCEL IDRETRY search
  SetErrorLevel 1
  Quit
  done:
SectionEnd
