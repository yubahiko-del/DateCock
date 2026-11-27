Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
d = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = d
exe = d & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(exe) Then
  ' Not set up yet: run the one-time setup (visible window) instead of just showing a message
  sh.Run """" & d & "\START_HERE.bat""", 1, False
Else
  sh.Run """" & exe & """ """ & d & """", 1, False
End If
