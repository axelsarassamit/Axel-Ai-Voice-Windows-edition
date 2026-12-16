; Axel AI Writer — Custom NSIS Windows Installer Hooks
; Registers Windows Explorer right-click menu for .txt and .md files during installation
; and cleans up registry entries completely upon uninstall.

!macro customInstall
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.txt\shell\AxelAIWriter" "" "Rewrite with Axel AI Writer"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.txt\shell\AxelAIWriter" "Icon" '"$INSTDIR\Axel AI Writer.exe",0'
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.txt\shell\AxelAIWriter\command" "" '"$INSTDIR\Axel AI Writer.exe" --rewrite-file "%1"'

  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.md\shell\AxelAIWriter" "" "Rewrite with Axel AI Writer"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.md\shell\AxelAIWriter" "Icon" '"$INSTDIR\Axel AI Writer.exe",0'
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\.md\shell\AxelAIWriter\command" "" '"$INSTDIR\Axel AI Writer.exe" --rewrite-file "%1"'
!macroend

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.txt\shell\AxelAIWriter"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.md\shell\AxelAIWriter"
!macroend
