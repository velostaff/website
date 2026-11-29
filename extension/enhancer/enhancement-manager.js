"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const { MediaProbe } = require("./media-probe");
const { ModelRegistry } = require("./model-registry");
const { OutputValidator } = require("./output-validator");
const { FFmpegEngine } = require("./engines/ffmpeg-engine");
const { RealESRGANEngine, isImagePath } = require("./engines/realesrgan-engine");

function createId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "job-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function ensureDir(dirPath) {
    if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
    return dirPath;
}

function clearDirectoryFiles(dirPath) {
    try {
        if (!dirPath || !fs.existsSync(dirPath)) return;
        fs.readdirSync(dirPath).forEach((name) => {
            const target = path.join(dirPath, name);
            try {
                if (fs.statSync(target).isFile()) fs.unlinkSync(target);
            } catch (error) {}
        });
    } catch (error) {}
}

function appendJsonLine(filePath, payload) {
    try {
        fs.appendFileSync(filePath, JSON.stringify(Object.assign({ ts: new Date().toISOString() }, payload || {})) + "\n", "utf8");
    } catch (error) {}
}

function getDefaultWritableRoot() {
    const appDataRoot = process.platform === "win32"
        ? (process.env.LOCALAPPDATA || os.tmpdir())
        : (process.env.HOME ? path.join(process.env.HOME, "Library", "Application Support") : os.tmpdir());
    return path.join(appDataRoot, "Keshav With Velo", "Enhancer");
}

function shouldUseRealESRGANVideo(job) {
    const settings = (job && job.settings) || {};
    if (shouldUseCpuSafeMode(job)) return false;
    if (!settings.upscale || !settings.aiScale || settings.aiScale <= 1) return false;
    if (settings.forceRealESRGANVideo) return true;
    const media = (job && job.media) || {};
    const frames = Math.max(1, Math.ceil((Number(media.duration) || 0) * (Number(media.fps) || 30)));
    const inputPixels = Math.max(1, (Number(media.width) || 1) * (Number(media.height) || 1));
    const megaPixelFrames = (inputPixels * frames) / 1000000;
    const limit = Math.max(1, Number(settings.videoAiMegaPixelLimit) || 12);
    return megaPixelFrames <= limit;
}

function shouldUseCpuSafeMode(job) {
    const settings = (job && job.settings) || {};
    const device = String(settings.processingDevice || settings.device || "").toLowerCase();
    return device === "cpu" || settings.useRealESRGAN === false || settings.cpuSafe === true;
}

function even(value) {
    const parsed = Math.max(2, Math.round(Number(value) || 2));
    return parsed % 2 === 0 ? parsed : parsed - 1;
}

function calculateTargetDimensions(media, settings) {
    const width = Math.max(0, parseInt((media || {}).width || 0, 10));
    const height = Math.max(0, parseInt((media || {}).height || 0, 10));
    const size = String((settings || {}).size || "original").toLowerCase();
    if (!width || !height || size === "original") return { width, height, label: width && height ? width + "x" + height : "Original" };
    if (size === "2x") return { width: even(width * 2), height: even(height * 2), label: "2x" };
    if (size === "1080p") {
        const targetHeight = width >= height ? 1080 : 1920;
        const scale = targetHeight / height;
        return { width: even(width * scale), height: even(height * scale), label: "1080p" };
    }
    if (size === "4k") {
        const maxLong = 3840;
        const maxShort = 2160;
        const targetLong = width >= height ? maxLong : maxShort;
        const targetShort = width >= height ? maxShort : maxLong;
        const scale = Math.min(targetLong / width, targetShort / height);
        return { width: even(width * scale), height: even(height * scale), label: "4K" };
    }
    return { width, height, label: "Original" };
}

function calculateRequiredAIScale(media, target) {
    const width = Math.max(1, parseInt((media || {}).width || 1, 10));
    const height = Math.max(1, parseInt((media || {}).height || 1, 10));
    const targetWidth = Math.max(width, parseInt((target || {}).width || width, 10));
    const targetHeight = Math.max(height, parseInt((target || {}).height || height, 10));
    const needed = Math.max(targetWidth / width, targetHeight / height);
    if (needed <= 1.05) return 1;
    if (needed <= 2.05) return 2;
    if (needed <= 3.05) return 3;
    return 4;
}

function createProcessingPlan(job) {
    const media = job.media || {};
    const settings = job.settings || {};
    const mediaType = isImagePath(job.input) ? "image" : "video";
    const mode = String(settings.qualityMode || "").toLowerCase();
    const qualityMode = mode === "high" || settings.encoder === "quality" || !!settings.qualityFirst;
    const balancedMode = mode === "balanced" || settings.encoder === "balanced";
    const cpuSafeMode = shouldUseCpuSafeMode(job);
    const target = calculateTargetDimensions(media, settings);
    let aiScale = !cpuSafeMode && settings.upscale ? calculateRequiredAIScale(media, target) : 1;
    if (!cpuSafeMode && settings.forceAiEnhance && settings.upscale && mediaType === "video" && aiScale < 2) aiScale = 2;
    if (!cpuSafeMode && mediaType === "image" && settings.upscale && aiScale < 2) aiScale = 2;
    const realESRGANScale = mediaType === "image" && aiScale > 1 ? 4 : aiScale;
    const aiOutputWidth = media.width && realESRGANScale ? even(media.width * realESRGANScale) : 0;
    const aiOutputHeight = media.height && realESRGANScale ? even(media.height * realESRGANScale) : 0;
    const model = settings.aiModel
        ? settings.aiModel
        : mediaType === "video" && aiScale > 1
        ? "realesr-animevideov3-x" + Math.max(2, Math.min(4, aiScale))
        : qualityMode && aiScale > 1
        ? "realesrgan-x4plus"
        : settings.preset === "smooth" && aiScale > 1
        ? "realesr-animevideov3-x" + Math.max(2, Math.min(4, aiScale))
        : "realesrgan-x4plus";
    return {
        mediaType,
        targetDimensions: target,
        aiScale,
        realESRGANScale,
        aiOutputWidth,
        aiOutputHeight,
        needsFinalResize: !!(target.width && target.height && realESRGANScale > 1 && (target.width !== aiOutputWidth || target.height !== aiOutputHeight)),
        model,
        aiGpu: settings.aiGpu || 0,
        tileSize: settings.tileSize == null ? ((qualityMode || balancedMode) ? 0 : (mediaType === "video" ? 256 : 0)) : settings.tileSize,
        threads: settings.threads || ((qualityMode || balancedMode) ? (mediaType === "video" ? "4:6:4" : "2:4:2") : (mediaType === "video" ? "4:6:4" : "2:4:2")),
        tta: !!settings.tta,
        processingDevice: cpuSafeMode ? "cpu" : "gpu",
        deviceName: settings.deviceName || ""
    };
}

function isRealESRGANMemoryError(error) {
    return /out.of.memory|outofmemory|memory|allocation|vulkan|vk::|failed.*allocate/i.test(String(error && error.message ? error.message : error || ""));
}

class EnhancementManager {
    constructor(options) {
        this.options = options || {};
        this.extensionRoot = this.options.extensionRoot || process.cwd();
        this.dataRoot = this.options.dataRoot || getDefaultWritableRoot();
        this.jobsRoot = this.options.jobsRoot || path.join(this.dataRoot, "EnhanceJobs");
        this.logsRoot = this.options.logsRoot || path.join(this.dataRoot, "logs");
        ensureDir(this.jobsRoot);
        ensureDir(this.logsRoot);
        this.mediaProbe = new MediaProbe({
            extensionRoot: this.extensionRoot,
            ffprobePath: this.options.ffprobePath
        });
        this.modelRegistry = new ModelRegistry({
            extensionRoot: this.extensionRoot
        });
        this.outputValidator = new OutputValidator();
        this.ffmpegEngine = new FFmpegEngine({
            extensionRoot: this.extensionRoot,
            ffmpegPath: this.options.ffmpegPath
        });
        this.realESRGANEngine = new RealESRGANEngine({
            extensionRoot: this.extensionRoot
        });
        this.activeJob = null;
    }

    createJob(request) {
        const jobId = createId();
        const root = ensureDir(path.join(this.jobsRoot, jobId));
        const job = {
            id: jobId,
            input: request.input,
            output: request.output,
            settings: request.settings || {},
            root,
            tempDir: ensureDir(path.join(root, "temp")),
            outputDir: ensureDir(path.join(root, "output")),
            logsDir: ensureDir(path.join(root, "logs")),
            logPath: path.join(root, "logs", "enhancer.log"),
            globalLogPath: path.join(this.logsRoot, "enhancer.log"),
            media: null,
            cancelled: false,
            timings: {},
            lastPercent: 0,
            startedAt: Date.now()
        };
        return job;
    }

    log(job, payload) {
        const entry = Object.assign({ jobId: job && job.id }, payload || {});
        if (job && job.logPath) appendJsonLine(job.logPath, entry);
        if (job && job.globalLogPath) appendJsonLine(job.globalLogPath, entry);
        if (this.options.onLog) this.options.onLog(entry);
    }

    progress(job, stage, percent, detail) {
        let safePercent = typeof percent === "number" ? percent : (job ? (job.lastPercent || 0) : null);
        if (job && safePercent !== null) {
            if (stage !== "Preparing") safePercent = Math.max(job.lastPercent || 0, safePercent);
            safePercent = Math.max(0, Math.min(100, safePercent));
            job.lastPercent = safePercent;
        }
        const payload = {
            jobId: job && job.id,
            stage,
            percent: safePercent,
            detail: detail || ""
        };
        this.log(job, { event: "progress", stage, percent: payload.percent, detail: payload.detail });
        if (this.options.onProgress) this.options.onProgress(payload);
    }

    runRealESRGANImageWithFallback(job, handlers) {
        const originalTile = job.settings.tileSize == null ? 0 : job.settings.tileSize;
        const candidates = originalTile ? [originalTile] : [0, 512, 256, 128];
        let index = 0;
        const attempt = () => {
            job.settings.tileSize = candidates[index];
            this.log(job, { event: "realesrgan.attempt", mode: "image", tileSize: job.settings.tileSize });
            return this.realESRGANEngine.processImage(job, handlers).catch((error) => {
                if (!isRealESRGANMemoryError(error) || index >= candidates.length - 1) throw error;
                index++;
                this.log(job, { event: "realesrgan.retry", reason: error.message || String(error), nextTileSize: candidates[index] });
                try {
                    if (job.output && fs.existsSync(job.output)) fs.unlinkSync(job.output);
                } catch (cleanupError) {}
                return attempt();
            });
        };
        return attempt();
    }

    runRealESRGANDirectoryWithFallback(inputDir, outputDir, job, handlers) {
        const originalTile = job.settings.tileSize == null ? 0 : job.settings.tileSize;
        const candidates = originalTile ? [originalTile] : [0, 512, 256, 128];
        let index = 0;
        const attempt = () => {
            job.settings.tileSize = candidates[index];
            this.log(job, { event: "realesrgan.attempt", mode: "directory", tileSize: job.settings.tileSize });
            return this.realESRGANEngine.processDirectory(inputDir, outputDir, job, handlers).catch((error) => {
                if (!isRealESRGANMemoryError(error) || index >= candidates.length - 1) throw error;
                index++;
                this.log(job, { event: "realesrgan.retry", reason: error.message || String(error), nextTileSize: candidates[index] });
                return attempt();
            });
        };
        return attempt();
    }

    startTiming(job, key) {
        if (job && job.timings) job.timings[key] = { start: Date.now(), seconds: 0 };
    }

    endTiming(job, key, extra) {
        if (!job || !job.timings || !job.timings[key]) return;
        job.timings[key].seconds = (Date.now() - job.timings[key].start) / 1000;
        this.log(job, Object.assign({ event: "timing", stage: key, seconds: job.timings[key].seconds }, extra || {}));
    }

    process(request) {
        const job = this.createJob(request || {});
        this.activeJob = job;
        this.log(job, {
            event: "job.start",
            input: job.input,
            output: job.output,
            settings: job.settings,
            executables: {
                ffmpeg: this.ffmpegEngine.detect(),
                ffprobe: this.mediaProbe.detect(),
                realesrgan: this.realESRGANEngine.detect()
            },
            models: this.modelRegistry.listStatus()
        });

        return Promise.resolve()
            .then(() => {
                this.progress(job, "Preparing", 0);
                if (!job.input || !fs.existsSync(job.input)) throw new Error("Selected media file was not found.");
                this.startTiming(job, "probe");
                return this.mediaProbe.probe(job.input);
            })
            .then((media) => {
                this.endTiming(job, "probe");
                job.media = media || {};
                job.plan = createProcessingPlan(job);
                job.settings.aiScale = job.plan.aiScale;
                job.settings.realESRGANScale = job.plan.realESRGANScale;
                job.settings.aiGpu = job.plan.aiGpu;
                job.settings.tileSize = job.plan.tileSize;
                job.settings.threads = job.plan.threads;
                job.settings.aiModel = job.plan.model;
                job.settings.targetDimensions = job.plan.targetDimensions;
                job.settings.tta = job.plan.tta;
                this.progress(job, "Analyzing", 2, media && media.warning ? media.warning : "");
                this.log(job, { event: "media.probe", media: job.media });
                this.log(job, { event: "plan.created", plan: job.plan });
                if (isImagePath(job.input)) {
                    if (shouldUseCpuSafeMode(job)) {
                        this.progress(job, "Enhancing", 2, job.plan);
                        this.log(job, { event: "pipeline.selected", pipeline: "image.ffmpeg-cpu-safe" });
                        this.startTiming(job, "cpu_ffmpeg");
                        return this.ffmpegEngine.enhanceImage(job, {
                            onProgress: (progress) => this.progress(job, progress.stage || "Enhancing", progress.percent, progress),
                            onLog: (entry) => this.log(job, entry)
                        }).then((result) => {
                            this.endTiming(job, "cpu_ffmpeg");
                            return result;
                        });
                    }
                    this.progress(job, "AI Enhancing", 2, job.plan);
                    this.log(job, { event: "pipeline.selected", pipeline: "image.realesrgan" });
                    const imageJob = job.plan.needsFinalResize ? Object.assign({}, job, { output: path.join(job.root, "final", "realesrgan.png") }) : job;
                    ensureDir(path.join(job.root, "final"));
                    this.startTiming(job, "realesrgan");
                    return this.runRealESRGANImageWithFallback(imageJob, {
                        onProgress: (progress) => this.progress(job, progress.stage || "Enhancing", progress.percent, progress),
                        onLog: (entry) => this.log(job, entry)
                    }).then((result) => {
                        this.endTiming(job, "realesrgan", { frames: 1 });
                        if (!job.plan.needsFinalResize) return result;
                        this.progress(job, "Encoding", null, { targetDimensions: job.plan.targetDimensions });
                        this.startTiming(job, "encode");
                        return this.ffmpegEngine.resizeImage(result.output, job.output, job.plan.targetDimensions, {
                            onProgress: (progress) => this.progress(job, progress.stage || "Encoding", progress.percent, progress),
                            onLog: (entry) => this.log(job, entry)
                        }).then((resizeResult) => {
                            this.endTiming(job, "encode");
                            return resizeResult;
                        });
                    });
                }
                if (shouldUseRealESRGANVideo(job)) {
                    this.progress(job, "AI Enhancing", 2, job.plan);
                    const engineState = this.realESRGANEngine.detect(job.plan.model);
                    if (!engineState.available) {
                        throw new Error("REAL-ESRGAN UNAVAILABLE. Missing: " + (engineState.missing || []).join(", "));
                    }
                    this.log(job, { event: "pipeline.selected", pipeline: "video.realesrgan-frames" });
                    const framesDir = ensureDir(path.join(job.root, "frames-input"));
                    const enhancedFramesDir = ensureDir(path.join(job.root, "frames-output"));
                    this.startTiming(job, "extract");
                    return this.ffmpegEngine.extractFrames(job, framesDir, {
                        onProgress: (progress) => this.progress(job, "Extracting Frames", progress.percent, progress),
                        onLog: (entry) => this.log(job, entry)
                    })
                        .then(() => {
                            this.endTiming(job, "extract");
                            this.progress(job, "AI Enhancing", null, job.plan);
                            this.startTiming(job, "realesrgan");
                            return this.runRealESRGANDirectoryWithFallback(framesDir, enhancedFramesDir, job, {
                                onProgress: (progress) => this.progress(job, progress.stage || "Enhancing", progress.percent, progress),
                                onLog: (entry) => this.log(job, entry)
                            });
                        })
                        .then(() => {
                            var processedFrames = 0;
                            try { processedFrames = fs.readdirSync(enhancedFramesDir).filter(function(name) { return /\.(png|jpe?g|webp)$/i.test(name); }).length; } catch (frameErr) {}
                            var aiSeconds = job.timings.realesrgan && job.timings.realesrgan.start ? (Date.now() - job.timings.realesrgan.start) / 1000 : 0;
                            this.endTiming(job, "realesrgan", {
                                frames: processedFrames,
                                fps: aiSeconds > 0 ? processedFrames / aiSeconds : 0
                            });
                            this.progress(job, "Encoding", null);
                            this.startTiming(job, "encode");
                            return this.ffmpegEngine.encodeFramesWithAudio(job, enhancedFramesDir, {
                                onProgress: (progress) => this.progress(job, progress.stage || "Encoding", progress.percent, progress),
                                onLog: (entry) => this.log(job, entry)
                            });
                        })
                        .then((result) => {
                            this.endTiming(job, "encode");
                            return result;
                        });
                }
                if (job.plan && job.plan.mediaType === "video" && job.plan.aiScale > 1) {
                    this.log(job, {
                        event: "pipeline.ai_video_skipped",
                        reason: "Video is too large for bundled Real-ESRGAN speed/quality budget; using fast FFmpeg enhance path.",
                        plan: job.plan
                    });
                }
                this.progress(job, "Enhancing", 2, job.plan);
                this.log(job, { event: "pipeline.selected", pipeline: "video.ffmpeg-legacy" });
                this.startTiming(job, "legacy_ffmpeg");
                return this.ffmpegEngine.enhance(job, {
                    onProgress: (progress) => this.progress(job, progress.stage || "Enhancing", progress.percent, progress),
                    onLog: (entry) => this.log(job, entry)
                }).then((result) => {
                    this.endTiming(job, "legacy_ffmpeg");
                    return result;
                });
            })
            .then((result) => {
                this.progress(job, "Encoding", null);
                return this.outputValidator.validateMedia(result.output, {
                    targetDimensions: job.plan && job.plan.aiScale > 1 ? job.plan.targetDimensions : null,
                    expectAudio: !!(job.media && job.media.hasAudio)
                }, this.mediaProbe).then((validation) => {
                    this.log(job, { event: "output.validate", validation });
                    if (!validation.ok) throw new Error(validation.error || "Output validation failed.");
                    this.progress(job, "Complete", 100);
                    this.log(job, { event: "job.complete", output: result.output, size: validation.size, outputMedia: validation.media, timings: job.timings, totalSeconds: (Date.now() - job.startedAt) / 1000 });
                    this.activeJob = null;
                    return {
                        ok: true,
                        jobId: job.id,
                        output: result.output,
                        media: job.media,
                        outputMedia: validation.media,
                        plan: job.plan,
                        jobRoot: job.root
                    };
                });
            })
            .catch((error) => {
                this.log(job, { event: "job.error", error: error.message || String(error) });
                this.activeJob = null;
                throw error;
            });
    }

    cancel() {
        if (!this.activeJob) return false;
        this.activeJob.cancelled = true;
        this.log(this.activeJob, { event: "job.cancel" });
        this.ffmpegEngine.cancel();
        this.realESRGANEngine.cancel();
        this.activeJob = null;
        return true;
    }
}

module.exports = {
    EnhancementManager
};
