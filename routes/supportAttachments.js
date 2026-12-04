const { scanAttachment } = require("./malwareScanner");
const multer = require("multer");
const sharp = require("sharp");
const crypto = require("crypto");
const path = require("path");

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf"
];

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: MAX_FILE_SIZE,
        files: 1,
        fields: 1,
        fieldSize: 10000,
        parts: 2
    },
    fileFilter(req, file, callback) {
        if (!allowedTypes.includes(file.mimetype)) {
            return callback(
                new Error("Unsupported file type.")
            );
        }

        callback(null, true);
    }
});

function receiveAttachment(req, res, next) {
    upload.single("attachment")(req, res, error => {
        if (error || !req.file) {
            return res.status(400).json({
                success: false,
                error: "Select a JPG, PNG, WebP or PDF file under 10 MB."
            });
        }

        next();
    });
}

async function validateAttachment(file) {
    if (!file || !file.buffer || !file.buffer.length) {
        throw new Error("Empty attachment.");
    }


 const scanningRequired =
     process.env.NODE_ENV === "production" ||
     process.env.ATTACHMENT_SCAN_REQUIRED === "true";

 if (scanningRequired) {

     let result;

     try {
         result = await scanAttachment(file.buffer);
     } catch (error) {
         const failure = new Error("Scanner unavailable.");
         failure.code = "ATTACHMENT_SCANNER_UNAVAILABLE";
         throw failure;
     }

     if (!result.clean) {
         const failure = new Error("Security screening failed.");
         failure.code = "ATTACHMENT_SECURITY_REJECTED";
         throw failure;
     }

 }

 let buffer = file.buffer;
    let mimeType = file.mimetype;

    let originalName = path.basename(
        file.originalname || "attachment"
    ).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 150);

    if (mimeType === "application/pdf") {
        if (buffer.subarray(0, 5).toString() !== "%PDF-") {
            throw new Error("Invalid PDF file.");
        }
    } else {
        const image = sharp(buffer, {
            limitInputPixels: 25000000,
            failOn: "error"
        });

        const metadata = await image.metadata();

        const formats = {
            jpeg: "image/jpeg",
            png: "image/png",
            webp: "image/webp"
        };

        if (formats[metadata.format] !== mimeType) {
            throw new Error("Invalid image format.");
        }

        buffer = await image
            .rotate()
            .resize({
                width: 2400,
                height: 2400,
                fit: "inside",
                withoutEnlargement: true
            })
            .webp({ quality: 92 })
            .toBuffer();

        mimeType = "image/webp";

        originalName =
            originalName.replace(/\.[^.]+$/, "") + ".webp";
    }

    if (buffer.length > MAX_FILE_SIZE) {
        throw new Error("Attachment exceeds 10 MB.");
    }

    return {
        id: crypto.randomUUID(),
        originalName: originalName || "attachment",
        mimeType,
        buffer
    };
}

module.exports = {
    receiveAttachment,
    validateAttachment
};
