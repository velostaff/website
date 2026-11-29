"use strict";

const fs = require("fs");
const { isImagePath } = require("./engines/realesrgan-engine");

class OutputValidator {
    validate(filePath) {
        if (!filePath) return { ok: false, error: "Output path is empty." };
        try {
            if (!fs.existsSync(filePath)) return { ok: false, error: "Output file was not created." };
            const stat = fs.statSync(filePath);
            if (!stat || stat.size <= 0) return { ok: false, error: "Output file is empty." };
            return { ok: true, size: stat.size };
        } catch (error) {
            return { ok: false, error: error.message || String(error) };
        }
    }

    validateMedia(filePath, expected, mediaProbe) {
        const basic = this.validate(filePath);
        if (!basic.ok) return Promise.resolve(basic);
        if (!mediaProbe || !mediaProbe.probe) return Promise.resolve(basic);
        return mediaProbe.probe(filePath).then((media) => {
            if (!media || !media.videoCodec) return { ok: false, error: "Output has no video/image stream.", media };
            const exp = expected || {};
            const target = exp.targetDimensions || {};
            if (target.width && target.height && (media.width !== target.width || media.height !== target.height)) {
                return { ok: false, error: "Output resolution mismatch. Expected " + target.width + "x" + target.height + ", got " + media.width + "x" + media.height + ".", media };
            }
            if (exp.expectAudio && !isImagePath(filePath) && !media.hasAudio) {
                return { ok: false, error: "Output audio stream is missing.", media };
            }
            return Object.assign({}, basic, { ok: true, media });
        });
    }
}

module.exports = { OutputValidator };
