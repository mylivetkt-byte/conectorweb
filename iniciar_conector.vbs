Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "E:\CONECTORWEB"
WshShell.Run "node src/index.js", 0, False
