"use strict";

const childProcess = require("child_process");
const fs = require("fs");
const path = require("path");

const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;
const MEMORY_ERROR_PATTERN = /out.of.memory|outofmemory|memory|allocation|vk::|vulkan.*fail|failed.*vulkan|failed.*allocate/i;

function fileExists(filePath) {
    try {
        return !!filePath && fs.existsSync(filePath);
    } catch (error) {
        return false;
    }
}

function resolveExecutable(options) {
    const opts = options || {};
    if (opts.executablePath && fileExists(opts.executablePath)) return opts.executablePath;
    const root = opts.extensionRoot || process.cwd();
    const platformFolder = process.platform === "darwin" ? "macos" : (process.platform === "win32" ? "windows" : "linux");
    const executable = process.platform === "win32" ? "realesrgan-ncnn-vulkan.exe" : "realesrgan-ncnn-vulkan";
    const candidates = [
        path.join(root, "enhancer", "realesrgan", platformFolder, executable),
        path.join(root, "enhancer", "realesrgan", executable)
    ];
    for (let i = 0; i < candidates.length; i++) {
        if (fileExists(candidates[i])) return candidates[i];
    }
    return "";
}

function resolveModelsPath(options) {
    const opts = options || {};
    if (opts.modelsPath && fileExists(opts.modelsPath)) return opts.modelsPath;
    const root = opts.extensionRoot || process.cwd();
    const platformFolder = process.platform === "darwin" ? "macos" : (process.platform === "win32" ? "windows" : "linux");
    const candidates = [
        path.join(root, "enhancer", "realesrgan", platformFolder, "models"),
        path.join(root, "enhancer", "models", "realesrgan")
    ];
    for (let i = 0; i < candidates.length; i++) {
        if (fileExists(candidates[i])) return candidates[i];
    }
    return "";
}

function isImagePath(filePath) {
    return IMAGE_EXTENSIONS.test(String(filePath || ""));
}

function chooseModel(settings) {
    if ((settings || {}).aiModel) return String(settings.aiModel);
    const preset = String((settings || {}).preset || "").toLowerCase();
    if (preset === "crisp" || preset === "clean" || preset === "social") return "realesrgan-x4plus";
    return "realesrgan-x4plus";
}

function chooseScale(settings) {
    if ((settings || {}).realESRGANScale) return Math.max(1, Math.min(4, parseInt(settings.realESRGANScale, 10) || 1));
    if ((settings || {}).aiScale) return Math.max(1, Math.min(4, parseInt(settings.aiScale, 10) || 1));
    const size = String((settings || {}).size || "original").toLowerCase();
    if (size === "2x") return 2;
    return 2;
}

function countImages(folderPath) {
    try {
        return fs.readdirSync(folderPath).filter((name) => /\.(png|jpe?g|webp)$/i.test(name)).length;
    } catch (error) {
        return 0;
    }
}

class RealESRGANEngine {
    constructor(options) {
        this.options = options || {};
        this.executablePath = resolveExecutable(this.options);
        this.modelsPath = resolveModelsPath(this.options);
        this.processes = new Set();
        this.lastGpuInfo = [];
    }

    detect(modelName) {
        const executableDir = this.executablePath ? path.dirname(this.executablePath) : "";
        const selectedModel = modelName || chooseModel(this.options.settings || {});
        const required = this.getRequiredFiles(selectedModel);
        const missing = required.filter((filePath) => !fileExists(filePath));
        return {
            executable: this.executablePath,
            cwd: executableDir,
            modelsPath: this.modelsPath,
            model: selectedModel,
            available: fileExists(this.executablePath) && fileExists(this.modelsPath) && missing.length === 0,
            missing,
            platform: process.platform
        };
    }

    getRequiredFiles(modelName) {
        const files = [];
        if (this.executablePath) files.push(this.executablePath);
        if (process.platform === "win32" && this.executablePath) {
            const executableDir = path.dirname(this.executablePath);
            files.push(path.join(executableDir, "vcomp140.dll"));
        }
        if (this.modelsPath && modelName) {
            files.push(path.join(this.modelsPath, modelName + ".param"));
            files.push(path.join(this.modelsPath, modelName + ".bin"));
        }
        return files;
    }

    validateForModel(modelName) {
        const state = this.detect(modelName);
        const missing = this.getRequiredFiles(modelName).filter((filePath) => !fileExists(filePath));
        if (!state.executable || !fileExists(state.executable)) missing.unshift("realesrgan-ncnn-vulkan executable");
        if (!state.modelsPath || !fileExists(state.modelsPath)) missing.push("Real-ESRGAN models directory");
        if (missing.length) {
            return {
                ok: false,
                error: "REAL-ESRGAN UNAVAILABLE. Missing: " + missing.join(", "),
                missing
            };
        }
        return { ok: true };
    }

    parseGpuInfo(text) {
        const found = [];
        String(text || "").split(/\r?\n/).forEach((line) => {
            const match = line.match(/^\[(\d+)\s+([^\]]+)\]/);
            if (match) {
                const index = parseInt(match[1], 10);
                const name = String(match[2] || "").trim();
                if (!found.some((gpu) => gpu.index === index && gpu.name === name)) {
                    found.push({ index, name, available: true });
                }
            }
        });
        if (found.length) this.lastGpuInfo = found;
        return found;
    }

    detectGPUs() {
        return this.lastGpuInfo.slice();
    }

    validateImageJob(job) {
        if (!job || !job.input || !isImagePath(job.input)) {
            return { ok: false, error: "Real-ESRGAN image input must be PNG, JPG, JPEG, or WebP." };
        }
        return this.validateForModel(chooseModel((job && job.settings) || {}));
    }

    buildImageArgs(job) {
        const settings = job.settings || {};
        const args = [
            "-i", job.input,
            "-o", job.output,
            "-s", String(chooseScale(settings)),
            "-n", chooseModel(settings),
            "-m", this.modelsPath,
            "-g", String(settings.aiGpu || 0),
            "-t", String(settings.tileSize == null ? 0 : settings.tileSize),
            "-j", String(settings.threads || "2:4:2"),
            "-f", "png",
            "-v"
        ];
        if (settings.tta) args.push("-x");
        return args;
    }

    processImage(job, handlers) {
        const callbacks = handlers || {};
        const validation = this.validateImageJob(job);
        if (!validation.ok) return Promise.reject(new Error(validation.error));
        const args = this.buildImageArgs(job);
        const executable = this.executablePath;
        let log = "";

        if (callbacks.onLog) {
            callbacks.onLog({
                event: "process.start",
                engine: "realesrgan",
                executable,
                args
            });
        }

        return new Promise((resolve, reject) => {
            const proc = childProcess.spawn(executable, args, {
                windowsHide: true,
                cwd: path.dirname(executable)
            });
            this.processes.add(proc);
            if (callbacks.onLog) callbacks.onLog({ event: "process.pid", engine: "realesrgan", pid: proc.pid, cwd: path.dirname(executable) });

            const onData = (chunk) => {
                const text = String(chunk || "");
                log += text;
                this.parseGpuInfo(text);
                const progressMatch = text.match(/(\d+(?:\.\d+)?)%/);
                if (progressMatch && callbacks.onProgress) {
                    const percent = Math.max(0, Math.min(95, parseFloat(progressMatch[1]) || 0));
                    callbacks.onProgress({
                        stage: "AI Enhancing",
                        percent: Math.min(90, 10 + (percent * 0.80)),
                        engine: "Real-ESRGAN",
                        gpu: this.lastGpuInfo[0] || null,
                        framesDone: 1,
                        framesTotal: 1
                    });
                }
            };

            proc.stdout.on("data", onData);
            proc.stderr.on("data", onData);

            proc.on("error", (error) => {
                this.processes.delete(proc);
                if (callbacks.onLog) callbacks.onLog({ event: "process.error", engine: "realesrgan", error: error.message || String(error) });
                reject(error);
            });

            proc.on("close", (code) => {
                this.processes.delete(proc);
                if (callbacks.onLog) callbacks.onLog({ event: "process.close", engine: "realesrgan", exitCode: code });
                if (proc.killed || code === null) {
                    reject(new Error("Enhancement cancelled."));
                    return;
                }
                if (code !== 0) {
                    const detail = String(log || "").split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
                    reject(new Error(detail || ("Real-ESRGAN failed with exit code " + code + ".")));
                    return;
                }
                if (callbacks.onProgress) {
                    callbacks.onProgress({
                        stage: "AI Enhancing",
                        percent: 90,
                        engine: "Real-ESRGAN",
                        gpu: this.lastGpuInfo[0] || null,
                        framesDone: 1,
                        framesTotal: 1
                    });
                }
                resolve({ output: job.output, exitCode: code });
            });
        });
    }

    processDirectory(inputDir, outputDir, job, handlers) {
        const callbacks = handlers || {};
        if (!fileExists(inputDir)) return Promise.reject(new Error("Frame input folder was not found."));
        const settings = (job && job.settings) || {};
        const modelName = chooseModel(settings);
        const validation = this.validateForModel(modelName);
        if (!validation.ok) return Promise.reject(new Error(validation.error));
        const args = [
            "-i", inputDir,
            "-o", outputDir,
            "-s", String(chooseScale(settings)),
            "-n", modelName,
            "-m", this.modelsPath,
            "-g", String(settings.aiGpu || 0),
            "-t", String(settings.tileSize == null ? 0 : settings.tileSize),
            "-j", String(settings.threads || "2:4:2"),
            "-f", "png",
            "-v"
        ];
        if (settings.tta) args.push("-x");
        const executable = this.executablePath;
        let log = "";

        if (callbacks.onLog) {
            callbacks.onLog({
                event: "process.start",
                engine: "realesrgan",
                executable,
                args
            });
        }

        return new Promise((resolve, reject) => {
            if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
            const totalFrames = countImages(inputDir);
            let progressTimer = null;
            let lastDoneFrames = -1;
            if (totalFrames > 0 && callbacks.onProgress) {
                progressTimer = setInterval(() => {
                    const doneFrames = countImages(outputDir);
                    if (doneFrames === lastDoneFrames) return;
                    lastDoneFrames = doneFrames;
                    const raw = Math.max(0, Math.min(100, (doneFrames / totalFrames) * 100));
                    callbacks.onProgress({
                        stage: "AI Enhancing",
                        percent: 10 + (raw * 0.80),
                        framesDone: doneFrames,
                        framesTotal: totalFrames,
                        engine: "Real-ESRGAN",
                        gpu: this.lastGpuInfo[0] || null
                    });
                }, 500);
            }
            const proc = childProcess.spawn(executable, args, {
                windowsHide: true,
                cwd: path.dirname(executable)
            });
            this.processes.add(proc);
            if (callbacks.onLog) callbacks.onLog({ event: "process.pid", engine: "realesrgan", pid: proc.pid, cwd: path.dirname(executable), framesTotal: totalFrames });

            const onData = (chunk) => {
                const text = String(chunk || "");
                log += text;
                this.parseGpuInfo(text);
            };

            proc.stdout.on("data", onData);
            proc.stderr.on("data", onData);

            proc.on("error", (error) => {
                if (progressTimer) clearInterval(progressTimer);
                this.processes.delete(proc);
                if (callbacks.onLog) callbacks.onLog({ event: "process.error", engine: "realesrgan", error: error.message || String(error) });
                reject(error);
            });

            proc.on("close", (code) => {
                if (progressTimer) clearInterval(progressTimer);
                this.processes.delete(proc);
                if (callbacks.onLog) callbacks.onLog({ event: "process.close", engine: "realesrgan", exitCode: code });
                if (proc.killed || code === null) {
                    reject(new Error("Enhancement cancelled."));
                    return;
                }
                if (code !== 0) {
                    const detail = String(log || "").split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
                    const baseError = detail || ("Real-ESRGAN failed with exit code " + code + ".");
                    const enhanced = MEMORY_ERROR_PATTERN.test(log) ? baseError + " GPU memory error detected." : baseError;
                    reject(new Error(enhanced));
                    return;
                }
                if (totalFrames > 0 && callbacks.onProgress) {
                    callbacks.onProgress({
                        stage: "AI Enhancing",
                        percent: 90,
                        framesDone: totalFrames,
                        framesTotal: totalFrames,
                        engine: "Real-ESRGAN",
                        gpu: this.lastGpuInfo[0] || null
                    });
                }
                resolve({ outputDir, exitCode: code });
            });
        });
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
    RealESRGANEngine,
    isImagePath,
    resolveExecutable,
    resolveModelsPath
};
