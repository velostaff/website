"use strict";

const childProcess = require("child_process");
const fs = require("fs");
const path = require("path");

function fileExists(filePath) {
    try {
        return !!filePath && fs.existsSync(filePath);
    } catch (error) {
        return false;
    }
}

function getBundledFfprobePath(extensionRoot) {
    if (!extensionRoot) return "";
    const executable = process.platform === "win32" ? "ffprobe.exe" : "ffprobe";
    return path.join(extensionRoot, "bin", "ffmpeg", executable);
}

function resolveFfprobePath(options) {
    const opts = options || {};
    if (opts.ffprobePath && opts.ffprobePath !== "ffprobe" && fileExists(opts.ffprobePath)) {
        return opts.ffprobePath;
    }
    const bundled = getBundledFfprobePath(opts.extensionRoot || "");
    if (fileExists(bundled)) return bundled;
    return opts.ffprobePath || "ffprobe";
}

function parseFps(value) {
    const raw = String(value || "").trim();
    if (!raw) return 0;
    const parts = raw.split("/");
    if (parts.length === 2) {
        const top = parseFloat(parts[0]);
        const bottom = parseFloat(parts[1]);
        return bottom ? top / bottom : 0;
    }
    const number = parseFloat(raw);
    return isFinite(number) ? number : 0;
}

function normalizeProbe(raw) {
    const data = raw || {};
    const streams = Array.isArray(data.streams) ? data.streams : [];
    const video = streams.find((stream) => stream && stream.codec_type === "video") || {};
    const audio = streams.find((stream) => stream && stream.codec_type === "audio") || {};
    const format = data.format || {};
    const duration = parseFloat(video.duration || format.duration || 0);
    return {
        width: parseInt(video.width || 0, 10) || 0,
        height: parseInt(video.height || 0, 10) || 0,
        fps: parseFps(video.avg_frame_rate || video.r_frame_rate),
        duration: isFinite(duration) ? duration : 0,
        videoCodec: video.codec_name || "",
        audioCodec: audio.codec_name || "",
        hasAudio: !!audio.codec_name,
        pixelFormat: video.pix_fmt || "",
        container: format.format_name || "",
        probeAvailable: true,
        warning: ""
    };
}

class MediaProbe {
    constructor(options) {
        this.options = options || {};
        this.ffprobePath = resolveFfprobePath(this.options);
    }

    detect() {
        return {
            executable: this.ffprobePath,
            available: this.ffprobePath !== "ffprobe" ? fileExists(this.ffprobePath) : true
        };
    }

    probe(inputPath) {
        const self = this;
        return new Promise((resolve) => {
            if (!inputPath || !fileExists(inputPath)) {
                resolve({
                    width: 0,
                    height: 0,
                    fps: 0,
                    duration: 0,
                    videoCodec: "",
                    audioCodec: "",
                    hasAudio: false,
                    pixelFormat: "",
                    container: "",
                    probeAvailable: false,
                    warning: "Input file was not found."
                });
                return;
            }

            const args = [
                "-v", "quiet",
                "-print_format", "json",
                "-show_format",
                "-show_streams",
                inputPath
            ];

            childProcess.execFile(self.ffprobePath, args, { windowsHide: true, maxBuffer: 1024 * 1024 * 4 }, (error, stdout) => {
                if (error) {
                    resolve({
                        width: 0,
                        height: 0,
                        fps: 0,
                        duration: 0,
                        videoCodec: "",
                        audioCodec: "",
                        hasAudio: false,
                        pixelFormat: "",
                        container: "",
                        probeAvailable: false,
                        warning: "FFprobe unavailable or failed: " + (error.message || String(error))
                    });
                    return;
                }
                try {
                    resolve(normalizeProbe(JSON.parse(String(stdout || "{}"))));
                } catch (parseError) {
                    resolve({
                        width: 0,
                        height: 0,
                        fps: 0,
                        duration: 0,
                        videoCodec: "",
                        audioCodec: "",
                        hasAudio: false,
                        pixelFormat: "",
                        container: "",
                        probeAvailable: false,
                        warning: "FFprobe output could not be parsed."
                    });
                }
            });
        });
    }
}

module.exports = {
    MediaProbe,
    getBundledFfprobePath,
    resolveFfprobePath,
    normalizeProbe
};
