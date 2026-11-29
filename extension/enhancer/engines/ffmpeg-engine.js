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

function getBundledFfmpegPath(extensionRoot) {
    if (!extensionRoot) return "";
    const executable = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
    return path.join(extensionRoot, "bin", "ffmpeg", executable);
}

function resolveFfmpegPath(options) {
    const opts = options || {};
    if (opts.ffmpegPath && opts.ffmpegPath !== "ffmpeg" && fileExists(opts.ffmpegPath)) {
        return opts.ffmpegPath;
    }
    const bundled = getBundledFfmpegPath(opts.extensionRoot || "");
    if (fileExists(bundled)) return bundled;
    return opts.ffmpegPath || "ffmpeg";
}

function parseFfmpegDuration(line) {
    const match = String(line || "").match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
    if (!match) return 0;
    return (parseInt(match[1], 10) * 3600) + (parseInt(match[2], 10) * 60) + parseFloat(match[3]);
}

function parseFfmpegTime(line) {
    const match = String(line || "").match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/i);
    if (!match) return 0;
    return (parseInt(match[1], 10) * 3600) + (parseInt(match[2], 10) * 60) + parseFloat(match[3]);
}

function scaleFilter(expression) {
    return "scale=" + expression + ":flags=spline+accurate_rnd+full_chroma_int";
}

function isQualityMode(settings) {
    const mode = String((settings || {}).qualityMode || "").toLowerCase();
    return mode === "high" || mode === "quality" || !!(settings || {}).qualityFirst;
}

function isBalancedMode(settings) {
    const mode = String((settings || {}).qualityMode || "").toLowerCase();
    return mode === "balanced" || (settings || {}).encoder === "balanced";
}

function isNaturalEnhanceMode(settings) {
    return isQualityMode(settings) || isBalancedMode(settings);
}

function appendVideoEncodeArgs(args, format, encoder, settings) {
    const qualityMode = isQualityMode(settings);
    const balancedMode = isBalancedMode(settings);
    if (format === "mov" && encoder === "prores") {
        args.push("-c:v", "prores_ks", "-profile:v", "3");
        return;
    }
    args.push(
        "-c:v", "libx264",
        "-preset", qualityMode || encoder === "quality" ? "slow" : (balancedMode ? "medium" : (encoder === "cpu" ? "medium" : "veryfast")),
        "-crf", qualityMode || encoder === "quality" ? "14" : (balancedMode ? "16" : "18"),
        "-pix_fmt", "yuv420p"
    );
    if (qualityMode || balancedMode || encoder === "quality") args.push("-movflags", "+faststart");
}

class FFmpegEngine {
    constructor(options) {
        this.options = options || {};
        this.ffmpegPath = resolveFfmpegPath(this.options);
        this.processes = new Set();
    }

    detect() {
        return {
            executable: this.ffmpegPath,
            available: this.ffmpegPath !== "ffmpeg" ? fileExists(this.ffmpegPath) : true
        };
    }

    buildLegacyEnhanceArgs(job) {
        const inputPath = job.input;
        const outputPath = job.output;
        const settings = job.settings || {};
        const format = settings.format || "mp4";
        const size = settings.size || "original";
        const fps = settings.fps || "original";
        const encoder = settings.encoder || "auto";
        const audio = settings.audio || "copy";
        const strength = Math.max(0, Math.min(100, parseInt(settings.strength || 65, 10))) / 100;
        const detail = Math.max(0, Math.min(100, parseInt(settings.detail || 55, 10))) / 100;
        const filters = [];

        if (settings.upscale && size === "2x") filters.push(scaleFilter("iw*2:ih*2"));
        else if (size === "1080p") filters.push(scaleFilter("-2:1080"));
        else if (size === "4k") filters.push(scaleFilter("-2:2160"));
        if (settings.denoise) {
            if (isNaturalEnhanceMode(settings)) filters.push("hqdn3d=0.60:0.55:1.25:0.95");
            else filters.push("hqdn3d=" + (1.0 + strength * 1.7).toFixed(2) + ":" + (0.9 + strength * 1.4).toFixed(2) + ":" + (2.4 + strength * 3.2).toFixed(2) + ":" + (1.8 + strength * 2.2).toFixed(2));
        }
        if (settings.denoise || settings.upscale) filters.push("deband");
        if (settings.sharpen || settings.upscale) filters.push("cas=strength=" + (isNaturalEnhanceMode(settings) ? (0.12 + detail * 0.10).toFixed(2) : (0.18 + detail * 0.28).toFixed(2)));
        if (settings.sharpen && !isNaturalEnhanceMode(settings)) filters.push("unsharp=5:5:" + (0.16 + detail * 0.42).toFixed(2) + ":3:3:0.00");
        if (settings.stabilize && settings.experimentalStabilize) filters.push("deshake");
        if (fps !== "original") filters.push("fps=" + fps);
        if (settings.smoothFps && fps === "60") filters.push("minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir");

        const args = ["-y", "-hide_banner", "-i", inputPath];
        if (filters.length) args.push("-vf", filters.join(","));
        appendVideoEncodeArgs(args, format, encoder, settings);
        if (audio === "aac") args.push("-c:a", "aac", "-b:a", "192k");
        else args.push("-c:a", "copy");
        args.push(outputPath);
        return args;
    }

    buildLegacyFilterChain(settings, options) {
        const opts = options || {};
        const size = settings.size || "original";
        const fps = settings.fps || "original";
        const strength = Math.max(0, Math.min(100, parseInt(settings.strength || 65, 10))) / 100;
        const detail = Math.max(0, Math.min(100, parseInt(settings.detail || 55, 10))) / 100;
        const filters = [];
        if (!opts.skipScale) {
            if (settings.upscale && size === "2x") filters.push(scaleFilter("iw*2:ih*2"));
            else if (size === "1080p") filters.push(scaleFilter("-2:1080"));
            else if (size === "4k") filters.push(scaleFilter("-2:2160"));
        }
        if (settings.denoise) {
            if (isNaturalEnhanceMode(settings)) filters.push("hqdn3d=0.60:0.55:1.25:0.95");
            else filters.push("hqdn3d=" + (1.0 + strength * 1.7).toFixed(2) + ":" + (0.9 + strength * 1.4).toFixed(2) + ":" + (2.4 + strength * 3.2).toFixed(2) + ":" + (1.8 + strength * 2.2).toFixed(2));
        }
        if (settings.denoise || settings.upscale) filters.push("deband");
        if (settings.sharpen || settings.upscale) filters.push("cas=strength=" + (isNaturalEnhanceMode(settings) ? (0.12 + detail * 0.10).toFixed(2) : (0.18 + detail * 0.28).toFixed(2)));
        if (settings.sharpen && !isNaturalEnhanceMode(settings)) filters.push("unsharp=5:5:" + (0.16 + detail * 0.42).toFixed(2) + ":3:3:0.00");
        if (settings.stabilize && settings.experimentalStabilize) filters.push("deshake");
        if (fps !== "original") filters.push("fps=" + fps);
        if (settings.smoothFps && fps === "60") filters.push("minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bidir");
        return filters;
    }

    run(args, handlers, progressOptions) {
        const callbacks = handlers || {};
        const executable = this.ffmpegPath;
        const progress = progressOptions || {};
        let duration = progress.duration || 0;
        let stderrLog = "";

        if (callbacks.onLog) {
            callbacks.onLog({
                event: "process.start",
                engine: "ffmpeg",
                executable,
                args
            });
        }

        return new Promise((resolve, reject) => {
            const proc = childProcess.spawn(executable, args, { windowsHide: true });
            this.processes.add(proc);
            if (callbacks.onLog) callbacks.onLog({ event: "process.pid", engine: "ffmpeg", pid: proc.pid, cwd: process.cwd() });

            proc.stderr.on("data", (chunk) => {
                const text = String(chunk || "");
                stderrLog += text;
                const detectedDuration = parseFfmpegDuration(text);
                if (detectedDuration) duration = detectedDuration;
                const currentTime = parseFfmpegTime(text);
                if (duration && currentTime && callbacks.onProgress) {
                    const minPercent = typeof progress.minPercent === "number" ? progress.minPercent : 0;
                    const maxPercent = typeof progress.maxPercent === "number" ? progress.maxPercent : 97;
                    const rawPercent = Math.max(0, Math.min(100, (currentTime / duration) * 100));
                    callbacks.onProgress({
                        stage: progress.stage || "Enhancing",
                        percent: Math.min(maxPercent, minPercent + ((rawPercent / 100) * (maxPercent - minPercent))),
                        currentTime,
                        duration
                    });
                }
            });

            proc.on("error", (error) => {
                this.processes.delete(proc);
                if (callbacks.onLog) callbacks.onLog({ event: "process.error", engine: "ffmpeg", error: error.message || String(error) });
                reject(error);
            });

            proc.on("close", (code) => {
                this.processes.delete(proc);
                if (callbacks.onLog) callbacks.onLog({ event: "process.close", engine: "ffmpeg", exitCode: code });
                if (proc.killed || code === null) {
                    reject(new Error("Enhancement cancelled."));
                    return;
                }
                if (code !== 0) {
                    const detail = String(stderrLog || "").split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
                    reject(new Error(detail || ("FFmpeg failed with exit code " + code + ".")));
                    return;
                }
                resolve({ exitCode: code });
            });
        });
    }

    extractFrames(job, framesDir, handlers) {
        const pattern = path.join(framesDir, "frame_%06d.png");
        const args = [
            "-y",
            "-hide_banner",
            "-i", job.input,
            "-fps_mode", "passthrough",
            pattern
        ];
        return this.run(args, handlers, {
            stage: "Extracting Frames",
            duration: job.media && job.media.duration,
            minPercent: 2,
            maxPercent: 10
        }).then(() => ({ pattern, framesDir }));
    }

    encodeFramesWithAudio(job, framesDir, handlers) {
        const settings = job.settings || {};
        const format = settings.format || "mp4";
        const encoder = settings.encoder || "auto";
        const audio = settings.audio || "copy";
        const media = job.media || {};
        const fps = settings.fps && settings.fps !== "original" ? parseFloat(settings.fps) : (media.fps || 30);
        const args = [
            "-y",
            "-hide_banner",
            "-framerate", String(fps || 30),
            "-i", path.join(framesDir, "frame_%06d.png")
        ];

        if (media.hasAudio) {
            args.push("-i", job.input, "-map", "0:v:0", "-map", "1:a:0");
        }

        const filters = this.buildLegacyFilterChain(settings, { skipScale: true });
        const target = settings.targetDimensions || {};
        if (target.width && target.height) filters.unshift(scaleFilter(parseInt(target.width, 10) + ":" + parseInt(target.height, 10)));
        if (filters.length) args.push("-vf", filters.join(","));

        appendVideoEncodeArgs(args, format, encoder, settings);

        if (media.hasAudio) {
            if (audio === "aac") args.push("-c:a", "aac", "-b:a", "192k");
            else args.push("-c:a", "copy");
            args.push("-shortest");
        }

        args.push(job.output);
        return this.run(args, handlers, {
            stage: "Encoding",
            duration: media.duration,
            minPercent: 90,
            maxPercent: 98
        }).then(() => ({ output: job.output, exitCode: 0 }));
    }

    buildImageEnhanceArgs(job) {
        const inputPath = job.input;
        const outputPath = job.output;
        const settings = job.settings || {};
        const filters = this.buildLegacyFilterChain(settings, { skipScale: false }).filter((filter) => {
            return !/^fps=/i.test(filter) && !/^minterpolate=/i.test(filter) && !/^deshake/i.test(filter);
        });
        const args = ["-y", "-hide_banner", "-i", inputPath];
        if (filters.length) args.push("-vf", filters.join(","));
        args.push("-frames:v", "1", outputPath);
        return args;
    }

    enhanceImage(job, handlers) {
        const callbacks = handlers || {};
        const args = this.buildImageEnhanceArgs(job);
        return this.run(args, callbacks, {
            stage: "Enhancing",
            minPercent: 5,
            maxPercent: 97
        }).then((result) => ({ output: job.output, exitCode: result.exitCode }));
    }

    resizeImage(inputPath, outputPath, target, handlers) {
        const args = [
            "-y",
            "-hide_banner",
            "-i", inputPath,
            "-vf", scaleFilter(parseInt(target.width, 10) + ":" + parseInt(target.height, 10)),
            "-frames:v", "1",
            outputPath
        ];
        return this.run(args, handlers, {
            stage: "Encoding",
            minPercent: 90,
            maxPercent: 97
        }).then(() => ({ output: outputPath, exitCode: 0 }));
    }

    enhance(job, handlers) {
        const callbacks = handlers || {};
        const args = this.buildLegacyEnhanceArgs(job);
        return this.run(args, callbacks, {
            stage: "Enhancing",
            duration: (job.media && job.media.duration) || 0,
            minPercent: 2,
            maxPercent: 97
        }).then((result) => ({ output: job.output, exitCode: result.exitCode }));
    }

    cancel() {
        this.processes.forEach((proc) => {
            try {
                if (proc && !proc.killed) proc.kill();
            } catch (error) {}
        });
        this.processes.clear();
    }
}

module.exports = {
    FFmpegEngine,
    getBundledFfmpegPath,
    resolveFfmpegPath,
    parseFfmpegDuration,
    parseFfmpegTime
};
