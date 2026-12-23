// Slyce Tool: Compress Image (Canvas Binary Search to Target KB) & Compress PDF

// ==========================================
// 1. COMPRESS IMAGE
// ==========================================
let compressImageFileObj = null;
let compressImageQuality = 80;
let compressImgOutputBlob = null;
let compressImgOutputName = "compressed.jpg";
let compressImgPreviewUrl = null;

function handleCompressImageFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
        showToast("Please select a valid image file (JPG, PNG, WEBP).", true);
        return;
    }

    compressImageFileObj = file;
    document.getElementById("compress-img-name").textContent = file.name;
    document.getElementById("compress-img-orig-size").textContent = "Original size: " + formatBytes(file.size);

    readFileAsDataURL(file).then((dataUrl) => {
        document.getElementById("compress-img-preview").src = dataUrl;
        loadImageFromUrl(dataUrl).then((img) => {
            document.getElementById("compress-img-dimensions").textContent = `Dimensions: ${img.naturalWidth} x ${img.naturalHeight} px`;
        }).catch(() => {});
    });

    document.getElementById("compress-img-dropzone").style.display = "none";
    document.getElementById("compress-img-workspace").style.display = "block";
    document.getElementById("compress-img-result").style.display = "none";
}

function setCompressImageQuality(val, btn) {
    compressImageQuality = parseInt(val, 10);
    document.getElementById("compress-img-quality-slider").value = val;
    document.getElementById("compress-img-quality-val").textContent = val + "%";
    document.querySelectorAll(".compress-img-preset").forEach((b) => b.classList.remove("active"));
    if (btn) btn.classList.add("active");
}

function updateCompressImageQualitySlider(val) {
    compressImageQuality = parseInt(val, 10);
    document.getElementById("compress-img-quality-val").textContent = val + "%";
    document.querySelectorAll(".compress-img-preset").forEach((b) => b.classList.remove("active"));
}

function resetCompressImage() {
    compressImageFileObj = null;
    compressImgOutputBlob = null;
    if (compressImgPreviewUrl) {
        revokeManagedObjectUrl(compressImgPreviewUrl);
        compressImgPreviewUrl = null;
    }
    document.getElementById("compress-img-workspace").style.display = "none";
    document.getElementById("compress-img-dropzone").style.display = "block";
    document.getElementById("compress-img-result").style.display = "none";
    document.getElementById("compress-img-target-kb").value = "";
}

function drawScaledImageCanvas(img, scale = 1.0, fillWhite = true) {
    const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (fillWhite) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
}

// Binary searches canvas JPEG/WebP quality to hit targetBytes closely without sacrificing sharpness
async function compressImageToTargetBytes(img, targetBytes, mimeType) {
    const fillWhite = mimeType === "image/jpeg";
    let scale = 1.0;
    let bestBlob = null;

    // Try up to 5 dimension steps if quality alone can't meet an aggressive target
    for (let step = 0; step < 5; step++) {
        const canvas = drawScaledImageCanvas(img, scale, fillWhite);

        // Quick check at quality=0.95 — if already <= target, keep highest quality
        const highBlob = await canvasToBlob(canvas, mimeType, 0.95);
        if (highBlob.size <= targetBytes) {
            return highBlob;
        }

        // Binary search between 0.08 and 0.95
        let lo = 0.08;
        let hi = 0.95;
        let stepBest = null;

        for (let iter = 0; iter < 9; iter++) {
            const mid = (lo + hi) / 2;
            const candidate = await canvasToBlob(canvas, mimeType, mid);
            if (candidate.size <= targetBytes) {
                stepBest = candidate;
                lo = mid;
            } else {
                hi = mid;
            }
            bestBlob = candidate;
        }

        if (stepBest) {
            return stepBest;
        }

        // Still larger than target -> scale dimensions down proportionally and repeat
        const ratio = Math.sqrt(targetBytes / Math.max(1, bestBlob.size));
        scale *= Math.max(0.5, Math.min(0.85, ratio * 0.95));
        if (Math.min(img.naturalWidth * scale, img.naturalHeight * scale) < 120) {
            break;
        }
    }

    return bestBlob;
}

async function executeCompressImage() {
    if (!compressImageFileObj) {
        showToast("Please select an image first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-compress-img");
    setButtonLoading(btn, true, "Compressing Image...", "Compress Image Now \u2192");

    try {
        const img = await loadImageFromFile(compressImageFileObj);
        const origType = (compressImageFileObj.type || "").toLowerCase();
        const targetKbRaw = parseFloat(document.getElementById("compress-img-target-kb").value);
        const hasTarget = !Number.isNaN(targetKbRaw) && targetKbRaw > 0;

        // PNG is lossless in canvas.toBlob, so switch to JPEG when targeting a specific KB size
        let outMime = origType === "image/webp" ? "image/webp" : "image/jpeg";
        let outExt = outMime === "image/webp" ? "webp" : "jpg";
        if (!hasTarget && origType === "image/png") {
            outMime = "image/jpeg";
            outExt = "jpg";
        }

        let resultBlob;
        if (hasTarget) {
            const targetBytes = Math.round(targetKbRaw * 1024);
            resultBlob = await compressImageToTargetBytes(img, targetBytes, outMime);
        } else {
            const canvas = drawScaledImageCanvas(img, 1.0, outMime === "image/jpeg");
            resultBlob = await canvasToBlob(canvas, outMime, Math.max(0.15, Math.min(0.95, compressImageQuality / 100)));
        }

        const origSize = compressImageFileObj.size;
        const savedPct = Math.max(0, Math.round(((origSize - resultBlob.size) / Math.max(1, origSize)) * 100));

        compressImgOutputBlob = resultBlob;
        compressImgOutputName = `${stripExtension(compressImageFileObj.name)}_compressed.${outExt}`;
        if (compressImgPreviewUrl) revokeManagedObjectUrl(compressImgPreviewUrl);
        compressImgPreviewUrl = createManagedObjectUrl(resultBlob);

        const resEl = document.getElementById("compress-img-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>Image Compressed Successfully!</h3>
            <p>Saved <strong>${savedPct}%</strong> of storage space (${formatBytes(origSize)} &rarr; <strong>${formatBytes(resultBlob.size)}</strong>).</p>
            <div style="margin: 16px auto; max-width: 260px;">
                <img src="${compressImgPreviewUrl}" alt="Compressed Preview" style="max-width: 100%; max-height: 180px; border-radius: 8px; border: 1px solid var(--border-color); object-fit: contain; background: var(--bg-card-hover);" />
            </div>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(compressImgOutputBlob, compressImgOutputName)">Download Compressed Image</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetCompressImage()">Compress Another Image</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast(`Image compressed! Saved ${savedPct}%`);
    } catch (err) {
        showToast("Error compressing image: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Compressing Image...", "Compress Image Now \u2192");
    }
}

// ==========================================
// 2. COMPRESS PDF BY SIZE OR PRESETS
// ==========================================
let compressCurrentFile = null;
let compressType = "target_size";
let compressPreset = "recommended";
let compressOutputBlob = null;
let compressOutputName = "compressed.pdf";

async function handleCompressFile(file) {
    if (!file) return;
    try {
        showToast("Analyzing PDF file size...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        compressCurrentFile = info;
        document.getElementById("compress-dropzone").style.display = "none";
        document.getElementById("compress-workspace").style.display = "block";
        document.getElementById("compress-result").style.display = "none";
        document.getElementById("compress-filename").textContent = info.name;
        document.getElementById("compress-orig-size").textContent = `Original: ${info.size_formatted}`;
        document.getElementById("compress-pages").textContent = `${info.pageCount} pages`;

        const origKb = Math.round(info.size / 1024);
        const halfKb = Math.max(50, Math.round(origKb * 0.5));
        if (halfKb > 1024) setTargetSize((halfKb / 1024).toFixed(1), "MB");
        else setTargetSize(halfKb, "KB");
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function setCompressType(type) {
    compressType = type;
    document.getElementById("btn-comp-target").classList.toggle("active", type === "target_size");
    document.getElementById("btn-comp-presets").classList.toggle("active", type === "presets");
    document.getElementById("panel-comp-target").style.display = type === "target_size" ? "block" : "none";
    document.getElementById("panel-comp-presets").style.display = type === "presets" ? "block" : "none";
}

function setTargetSize(val, unit) {
    document.getElementById("target-size-val").value = val;
    document.getElementById("target-size-unit").value = unit;
}

function selectPreset(preset) {
    compressPreset = preset;
    document.querySelectorAll(".preset-card").forEach((c) => c.classList.remove("selected"));
    const selectedInput = document.getElementById(`preset-${preset}`);
    if (selectedInput) {
        selectedInput.checked = true;
        selectedInput.closest(".preset-card").classList.add("selected");
    }
}

function resetCompress() {
    compressCurrentFile = null;
    compressOutputBlob = null;
    document.getElementById("compress-workspace").style.display = "none";
    document.getElementById("compress-dropzone").style.display = "block";
    document.getElementById("compress-result").style.display = "none";
}

async function rebuildCompressedPdf(pdfJsDoc, dpi, quality, grayscale) {
    const { PDFDocument } = window.PDFLib;
    const outDoc = await PDFDocument.create();
    const scale = dpi / 72;

    for (let p = 1; p <= pdfJsDoc.numPages; p++) {
        const page = await pdfJsDoc.getPage(p);
        const baseVp = page.getViewport({ scale: 1.0 });
        const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, p, scale, grayscale);
        const jpgBlob = await canvasToBlob(canvas, "image/jpeg", quality);
        const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
        const jpgImg = await outDoc.embedJpg(jpgBytes);

        const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
        outPage.drawImage(jpgImg, {
            x: 0,
            y: 0,
            width: baseVp.width,
            height: baseVp.height
        });
    }

    return await outDoc.save({ useObjectStreams: true });
}

async function executeCompress() {
    if (!compressCurrentFile) {
        showToast("Please select a PDF first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-compress");
    setButtonLoading(btn, true, "Compressing...", "Compress Document \u2192");

    const grayscale = document.getElementById("comp-grayscale").checked;
    let pdfJsDoc = null;

    try {
        pdfJsDoc = await openPdfJsDocument(compressCurrentFile.bytes);
        let bestBytes = null;

        if (compressType === "presets") {
            const presetMap = {
                extreme: { dpi: 96, quality: 0.48 },
                recommended: { dpi: 130, quality: 0.68 },
                low: { dpi: 165, quality: 0.84 }
            };
            const cfg = presetMap[compressPreset] || presetMap.recommended;
            bestBytes = await rebuildCompressedPdf(pdfJsDoc, cfg.dpi, cfg.quality, grayscale);
        } else {
            const val = parseFloat(document.getElementById("target-size-val").value);
            const unit = document.getElementById("target-size-unit").value;
            const targetBytes = (!Number.isNaN(val) && val > 0)
                ? (unit === "MB" ? val * 1024 * 1024 : val * 1024)
                : compressCurrentFile.size * 0.5;

            const attempts = [
                { dpi: 150, quality: 0.78 },
                { dpi: 130, quality: 0.65 },
                { dpi: 110, quality: 0.54 },
                { dpi: 96, quality: 0.42 },
                { dpi: 78, quality: 0.34 },
                { dpi: 64, quality: 0.26 }
            ];

            for (const attempt of attempts) {
                const candidate = await rebuildCompressedPdf(pdfJsDoc, attempt.dpi, attempt.quality, grayscale);
                bestBytes = candidate;
                if (candidate.byteLength <= targetBytes) {
                    break;
                }
            }
        }

        const origSize = compressCurrentFile.size;
        const newSize = bestBytes.byteLength;
        const savedBytes = Math.max(0, origSize - newSize);
        const savedPct = origSize > 0 ? Math.max(0, Math.round((savedBytes / origSize) * 100)) : 0;

        compressOutputBlob = new Blob([bestBytes], { type: "application/pdf" });
        compressOutputName = `${stripExtension(compressCurrentFile.name)}_compressed.pdf`;

        const resEl = document.getElementById("compress-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDF Compressed Successfully!</h3>
            <p>File reduced by <strong>${savedPct}%</strong> (saved ${formatBytes(savedBytes)})</p>
            <div class="result-stats-row">
                <div class="result-stat-item"><span class="stat-label">Original Size</span><span class="stat-val">${formatBytes(origSize)}</span></div>
                <div class="result-stat-item"><span class="stat-label">Compressed Size</span><span class="stat-val stat-savings">${formatBytes(newSize)}</span></div>
                <div class="result-stat-item"><span class="stat-label">Space Saved</span><span class="stat-val stat-savings">-${savedPct}%</span></div>
            </div>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(compressOutputBlob, compressOutputName)">Download Compressed PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetCompress()">Compress Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("PDF compressed successfully!");
    } catch (err) {
        showToast("Error compressing: " + err.message, true);
    } finally {
        if (pdfJsDoc) await pdfJsDoc.destroy();
        setButtonLoading(btn, false, "Compressing...", "Compress Document \u2192");
    }
}
