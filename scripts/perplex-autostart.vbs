' Starts the PerPlex server with no visible window. Used by the "PerPlex" scheduled task.
' Output goes to data\perplex.log. If PerPlex is already running, the new copy exits.
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
If Not fso.FolderExists(root & "\data") Then fso.CreateFolder(root & "\data")
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = root
shell.Run "cmd /c ""node server\index.js >> data\perplex.log 2>&1""", 0, False
