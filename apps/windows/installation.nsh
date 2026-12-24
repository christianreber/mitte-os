!macro customInstall
  WriteRegStr HKCU "Software\Classes\mitte" "" "URL:Mitte"
  WriteRegStr HKCU "Software\Classes\mitte" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\mitte\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr HKCU "Software\Classes\mitte\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
!macroend

!macro customUnInstall
  ReadRegStr $0 HKCU "Software\Classes\mitte\shell\open\command" ""
  ${If} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
    DeleteRegKey HKCU "Software\Classes\mitte"
  ${EndIf}
!macroend
