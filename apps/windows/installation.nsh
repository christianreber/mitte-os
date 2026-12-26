!macro customInit
  # Vor dem Ersetzen der bisherigen Programmdateien auch manuelle Updates erkennen.
  Var /GLOBAL mitteNeu
  ${IfNot} ${isUpdated}
  ${AndIfNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    StrCpy $mitteNeu "1"
  ${EndIf}
!macroend

!macro customInstall
  # Die App bestätigt die neue Symbolwahl im Profil. Die Sitzung bleibt erhalten.
  ${If} $mitteNeu == "1"
  ${AndIf} ${FileExists} "$APPDATA\${PRODUCT_FILENAME}\einstellungen.json"
    FileOpen $0 "$APPDATA\${PRODUCT_FILENAME}\symbol-auswaehlen" a
    ${IfNot} ${Errors}
      FileClose $0
    ${EndIf}
  ${EndIf}
  WriteRegStr HKCU "Software\Classes\mitte" "" "URL:Mitte"
  WriteRegStr HKCU "Software\Classes\mitte" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\mitte\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "Software\Classes\mitte\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
!macroend

!macro customUnInstall
  # Windows kann die Programmdatei nach dem Beenden noch kurz sperren.
  # Bei Updates übernimmt der Installer selbst das Verschieben und Zurücksetzen.
  ${IfNot} ${isUpdated}
    StrCpy $0 40
    ${DoWhile} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ClearErrors
      Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${IfNot} ${Errors}
        ${ExitDo}
      ${EndIf}
      IntOp $0 $0 - 1
      ${If} $0 == 0
        # Bei einer dauerhaften Sperre die Registrierung für einen neuen Versuch behalten.
        MessageBox MB_OK|MB_ICONEXCLAMATION "Mitte ist noch in Verwendung. Bitte beende Mitte und versuche die Deinstallation erneut." /SD IDOK
        SetErrorLevel 1
        Abort
      ${EndIf}
      Sleep 250
    ${Loop}
  ${EndIf}
  ReadRegStr $0 HKCU "Software\Classes\mitte\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
    DeleteRegKey HKCU "Software\Classes\mitte"
  ${EndIf}
!macroend
