"use strict";

const fs = require("fs");
const path = require("path");

class ModelRegistry {
    constructor(options) {
        this.options = options || {};
        this.root = this.options.modelsRoot || path.join(this.options.extensionRoot || process.cwd(), "enhancer", "models");
        this.extensionRoot = this.options.extensionRoot || process.cwd();
    }

    getModelPath(engineName, modelName) {
        return path.join(this.root, String(engineName || ""), String(modelName || ""));
    }

    validate(engineName, modelName) {
        const modelPath = this.getModelPath(engineName, modelName);
        let exists = false;
        try { exists = fs.existsSync(modelPath); } catch (error) {}
        return {
            engine: engineName || "",
            model: modelName || "",
            path: modelPath,
            exists
        };
    }

    listStatus() {
        return {
            realesrgan: this.validateRealESRGAN(),
            face: this.validate("face", ""),
            rife: this.validate("rife", "")
        };
    }

    validateRealESRGAN() {
        const platformFolder = process.platform === "darwin" ? "macos" : (process.platform === "win32" ? "windows" : "linux");
        const modelRoot = path.join(this.extensionRoot, "enhancer", "realesrgan", platformFolder, "models");
        const required = [
            "realesrgan-x4plus.param",
            "realesrgan-x4plus.bin"
        ];
        const missing = required.filter((name) => {
            try { return !fs.existsSync(path.join(modelRoot, name)); } catch (error) { return true; }
        });
        return {
            engine: "realesrgan",
            path: modelRoot,
            exists: missing.length === 0,
            missing
        };
    }
}

module.exports = { ModelRegistry };
