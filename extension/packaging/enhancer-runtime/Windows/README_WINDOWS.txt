Keshav With Velo Enhancer Runtime - Windows

This folder contains the Windows runtime files needed by the Enhancer:

- bin/ffmpeg/ffmpeg.exe
- bin/ffmpeg/ffprobe.exe
- enhancer/realesrgan/windows/realesrgan-ncnn-vulkan.exe
- enhancer/realesrgan/windows/models/*
- enhancer/realesrgan/windows/vcomp140.dll

Install:

1. Close After Effects.
2. Right-click install-windows-runtime.ps1 and choose "Run with PowerShell".
3. If your extension is inside Program Files, run PowerShell as Administrator.
4. Reopen After Effects and reload Keshav With Velo.

Default install target:

C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\KESHAVWITHVELO

Requirement:

- Updated GPU driver with Vulkan support is recommended for Real-ESRGAN.
