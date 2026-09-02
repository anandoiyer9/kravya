Output "outputs/videos/kraya-live-proof-2026-09-02/kraya-terminal-mismatch.mp4"
Set Shell "zsh"
Set Width 1440
Set Height 810
Set FontSize 20
Set TypingSpeed 12ms
Set Theme { "name": "Kraya Proof", "background": "#071827", "foreground": "#f3f7f5", "black": "#071827", "red": "#f08a79", "green": "#6fd0b1", "yellow": "#efc76f", "blue": "#78b8d8", "magenta": "#c99bd7", "cyan": "#65c6b8", "white": "#f3f7f5", "brightBlack": "#698078", "brightRed": "#f08a79", "brightGreen": "#6fd0b1", "brightYellow": "#efc76f", "brightBlue": "#78b8d8", "brightMagenta": "#c99bd7", "brightCyan": "#65c6b8", "brightWhite": "#ffffff" }
Hide
Type "clear"
Enter
Show
Type "node scripts/video/verify-public-receipt.mjs --expect mismatch"
Enter
Sleep 14s
