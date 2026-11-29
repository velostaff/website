Keshav With Velo Enhancer Runtime - macOS

Important:

This package folder is prepared, but the macOS runtime binaries are not currently bundled in this Windows project.

Needed files for full macOS AI Enhancer support:

- bin/ffmpeg/ffmpeg
- bin/ffmpeg/ffprobe
- enhancer/realesrgan/macos/realesrgan-ncnn-vulkan
- enhancer/realesrgan/macos/models/*

Install:

1. Place the macOS binaries in the folders above.
2. Double-click install-macos-runtime.command.
3. If installing to /Library/Application Support, the script will ask for admin password.
4. Reopen After Effects and reload Keshav With Velo.

DMG:

Run create-macos-dmg.command on a Mac after adding the macOS binaries. Windows cannot create a valid Apple DMG without macOS hdiutil.
