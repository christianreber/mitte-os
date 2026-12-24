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

Var Datei
Var Pruefsumme
Section
  ${If} ${IsNativeARM64}
    StrCpy $Datei "${DATEI_ARM64}"
    StrCpy $Pruefsumme "${HASH_ARM64}"
  ${ElseIf} ${IsNativeAMD64}
    StrCpy $Datei "${DATEI_X64}"
    StrCpy $Pruefsumme "${HASH_X64}"
  ${Else}
    MessageBox MB_OK|MB_ICONSTOP "Mitte benötigt Windows für x64 oder ARM64." /SD IDOK
    SetErrorLevel 1
    Quit
  ${EndIf}

  InitPluginsDir
  StrCpy $1 "$PLUGINSDIR\$Datei"
  suchen:
  ClearErrors
  ${If} ${FileExists} "$EXEDIR\$Datei"
    CopyFiles /SILENT "$EXEDIR\$Datei" "$PLUGINSDIR"
    IfErrors fehler
  ${Else}
    !ifdef QUELLE
      DetailPrint "Mitte wird heruntergeladen …"
      INetC::get /SILENT /ENDTIMEOUT 60000 "${QUELLE}/$Datei" "$1" /END
      Pop $0
      StrCmp $0 "OK" pruefen fehler
    !else
      MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Bitte entpacke den gesamten Testordner. Die Datei $Datei muss neben diesem Installer liegen." /SD IDCANCEL IDRETRY suchen
      SetErrorLevel 1
      Quit
    !endif
  ${EndIf}

  pruefen:
  DetailPrint "Installationspaket wird geprüft …"
  ${StdUtils.HashFile} $0 "SHA2-512" "$1"
  StrCmp $0 $Pruefsumme installieren
  Delete "$1"
  MessageBox MB_OK|MB_ICONSTOP "Das Installationspaket ist unvollständig oder wurde verändert. Bitte lade es erneut herunter." /SD IDOK
  SetErrorLevel 1
  Quit

  installieren:
  DetailPrint "Mitte wird für dein Benutzerkonto eingerichtet …"
  ClearErrors
  IfSilent still
  ExecWait '"$1" /S --force-run' $0
  Goto ergebnis
  still:
  ExecWait '"$1" /S' $0
  ergebnis:
  IfErrors fehler
  StrCmp $0 0 fertig
  fehler:
  Delete "$1"
  MessageBox MB_RETRYCANCEL|MB_ICONSTOP "Die Installation ist fehlgeschlagen. Prüfe den Speicherplatz und die Verbindung und versuche es erneut." /SD IDCANCEL IDRETRY suchen
  SetErrorLevel 1
  Quit
  fertig:
SectionEnd
