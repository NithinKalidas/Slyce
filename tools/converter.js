// Slyce Tool: Image Converter, Image <-> PDF & Lazy-Loaded Background Remover

// ==========================================
// 1. IMAGE <-> PDF CONVERTER
// ==========================================
let pdfToImgFile = null;
let pdfToImgOutputBlob = null;
let pdfToImgOutputName = "pages_images.zip";
let imgToPdfList = [];
let imgToPdfOutputBlob = null;
let imgToPdfOutputName = "images_to_pdf.pdf";

function setConvertSubtab(tab) {
    document.getElementById("btn-subtab-pdf-to-img").classList.toggle("active", tab === "pdf-to-img");
    document.getElementById("btn-subtab-img-to-pdf").classList.toggle("active", tab === "img-to-pdf");
    document.getElementById("subtab-panel-pdf-to-img").style.display = tab === "pdf-to-img" ? "block" : "none";
    document.getElementById("subtab-panel-img-to-pdf").style.display = tab === "img-to-pdf" ? "block" : "none";
}

async function handlePdfToImgFile(file) {
    if (!file) return;
    try {
        showToast("Loading PDF...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        pdfToImgFile = info;

        document.getElementById("pdf-to-img-dropzone").style.display = "none";
        document.getElementById("pdf-to-img-workspace").style.display = "block";
        document.getElementById("pdf-to-img-result").style.display = "none";
        document.getElementById("pdf-to-img-name").textContent = info.name;
        document.getElementById("pdf-to-img-pages").textContent = info.needsPassword ? "Locked" : `${info.pageCount} pages`;
        document.getElementById("pdf-to-img-size").textContent = info.size_formatted;

        const pwCard = document.getElementById("pdf-to-img-password-card");
        const lockedBadge = document.getElementById("pdf-to-img-locked-badge");
        const pwInput = document.getElementById("pdf-to-img-password");
        const pwError = document.getElementById("pdf-to-img-pw-error");
        const btnText = document.querySelector("#btn-do-pdf-to-img .btn-text");

        pwInput.value = "";
        pwInput.type = "password";
        pwInput.classList.remove("input-error");
        pwError.style.display = "none";
        pwError.textContent = "";
        document.getElementById("btn-toggle-pdf-img-pw").textContent = "Show";

        if (info.needsPassword) {
            lockedBadge.style.display = "inline-flex";
            pwCard.style.display = "block";
            if (btnText) btnText.textContent = "Unlock & Convert to Images \u2192";
            showToast("This PDF is password-protected. Enter password to continue.");
            setTimeout(() => pwInput.focus(), 100);
        } else {
            lockedBadge.style.display = "none";
            pwCard.style.display = "none";
            if (btnText) btnText.textContent = "Convert to Images \u2192";
        }
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function togglePdfToImgPasswordVisibility() {
    const pwInput = document.getElementById("pdf-to-img-password");
    const toggleBtn = document.getElementById("btn-toggle-pdf-img-pw");
    if (!pwInput) return;
    if (pwInput.type === "password") {
        pwInput.type = "text";
        toggleBtn.textContent = "Hide";
    } else {
        pwInput.type = "password";
        toggleBtn.textContent = "Show";
    }
}

function resetPdfToImg() {
    pdfToImgFile = null;
    pdfToImgOutputBlob = null;
    document.getElementById("pdf-to-img-workspace").style.display = "none";
    document.getElementById("pdf-to-img-dropzone").style.display = "block";
    document.getElementById("pdf-to-img-result").style.display = "none";
    const pwInput = document.getElementById("pdf-to-img-password");
    const pwError = document.getElementById("pdf-to-img-pw-error");
    if (pwInput) {
        pwInput.value = "";
        pwInput.classList.remove("input-error");
    }
    const saveLogCb = document.getElementById("pdf-to-img-save-log");
    if (saveLogCb) saveLogCb.checked = false;
    if (pwError) {
        pwError.style.display = "none";
        pwError.textContent = "";
    }
    document.getElementById("pdf-to-img-password-card").style.display = "none";
    document.getElementById("pdf-to-img-locked-badge").style.display = "none";
}

async function executePdfToImg() {
    if (!pdfToImgFile) {
        showToast("Please select a PDF first.", true);
        return;
    }

    const pwCard = document.getElementById("pdf-to-img-password-card");
    const pwInput = document.getElementById("pdf-to-img-password");
    const pwError = document.getElementById("pdf-to-img-pw-error");
    const password = pwInput ? pwInput.value : "";

    if (pdfToImgFile.needsPassword && !password) {
        pwCard.style.display = "block";
        pwError.textContent = "This PDF is password-protected. Enter password to continue.";
        pwError.style.display = "block";
        pwInput.classList.add("input-error");
        pwInput.focus();
        showToast("Please enter the PDF password to continue.", true);
        return;
    }

    pwError.style.display = "none";
    pwError.textContent = "";
    pwInput.classList.remove("input-error");

    const btn = document.getElementById("btn-do-pdf-to-img");
    const defaultLabel = pdfToImgFile.needsPassword ? "Unlock & Convert to Images \u2192" : "Convert to Images \u2192";
    setButtonLoading(btn, true, "Rendering Images...", defaultLabel);

    const fmt = document.getElementById("pdf-to-img-format").value; // png | jpeg
    const dpi = parseInt(document.getElementById("pdf-to-img-dpi").value, 10) || 150;
    const scale = dpi / 72;
    const mime = fmt === "jpeg" ? "image/jpeg" : "image/png";
    const ext = fmt === "jpeg" ? "jpg" : "png";

    let pdfDoc = null;
    try {
        pdfDoc = await openPdfJsDocument(pdfToImgFile.bytes, password);
        if (pdfToImgFile.needsPassword && password) {
            const saveLogCb = document.getElementById("pdf-to-img-save-log");
            if (saveLogCb && saveLogCb.checked && typeof window.appendUnlockLogEntry === "function") {
                window.appendUnlockLogEntry(pdfToImgFile.name, password);
            }
        }
        const totalPages = pdfDoc.numPages;
        const baseName = stripExtension(pdfToImgFile.name);
        const renderedItems = [];

        for (let p = 1; p <= totalPages; p++) {
            const { canvas } = await renderPdfPageToCanvas(pdfDoc, p, scale);
            const blob = await canvasToBlob(canvas, mime, fmt === "jpeg" ? 0.92 : undefined);
            renderedItems.push({
                name: `${baseName}_page_${p}.${ext}`,
                blob
            });
        }

        let isZip = false;
        if (renderedItems.length === 1) {
            pdfToImgOutputBlob = renderedItems[0].blob;
            pdfToImgOutputName = renderedItems[0].name;
        } else {
            isZip = true;
            const zip = new window.JSZip();
            for (const item of renderedItems) {
                zip.file(item.name, item.blob);
            }
            pdfToImgOutputBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
            pdfToImgOutputName = `${baseName}_images.zip`;
        }

        const resEl = document.getElementById("pdf-to-img-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>Pages Converted to Images!</h3>
            <p>Rendered <strong>${totalPages}</strong> high-resolution page image(s) (${formatBytes(pdfToImgOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(pdfToImgOutputBlob, pdfToImgOutputName)">Download ${isZip ? "Images ZIP Archive" : "Image"}</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetPdfToImg()">Convert Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Images rendered successfully!");
    } catch (err) {
        if (err && (err.name === "PasswordException" || String(err.message || "").toLowerCase().includes("password"))) {
            pdfToImgFile.needsPassword = true;
            document.getElementById("pdf-to-img-locked-badge").style.display = "inline-flex";
            pwCard.style.display = "block";
            pwError.textContent = "Incorrect password. Please re-enter the password.";
            pwError.style.display = "block";
            pwInput.classList.add("input-error");
            pwInput.focus();
            pwInput.select();
            showToast("Incorrect password. Please try again.", true);
        } else {
            showToast("Error: " + err.message, true);
        }
    } finally {
        if (pdfDoc) await pdfDoc.destroy();
        setButtonLoading(btn, false, "Rendering Images...", pdfToImgFile && pdfToImgFile.needsPassword ? "Unlock & Convert to Images \u2192" : "Convert to Images \u2192");
    }
}

// Images to PDF
function handleImgToPdfFiles(files) {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((f) => {
        if (f.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|bmp)$/i.test(f.name)) {
            imgToPdfList.push({ file: f, previewUrl: URL.createObjectURL(f) });
        }
    });
    renderImgToPdfCards();
}

function renderImgToPdfCards() {
    const dropzone = document.getElementById("img-to-pdf-dropzone");
    const workspace = document.getElementById("img-to-pdf-workspace");
    const grid = document.getElementById("img-to-pdf-list");
    const countBadge = document.getElementById("img-to-pdf-count");

    if (imgToPdfList.length === 0) {
        workspace.style.display = "none";
        dropzone.style.display = "block";
        return;
    }
    dropzone.style.display = "none";
    workspace.style.display = "block";
    countBadge.textContent = `${imgToPdfList.length} image${imgToPdfList.length > 1 ? "s" : ""}`;
    grid.innerHTML = "";

    imgToPdfList.forEach((entry, index) => {
        const card = document.createElement("div");
        card.className = "pdf-card";
        card.innerHTML = `
            <div class="pdf-card-thumb"><img src="${entry.previewUrl}" alt="${escapeHtmlStr(entry.file.name)}"></div>
            <div class="pdf-card-body">
                <div class="pdf-card-title" title="${escapeHtmlStr(entry.file.name)}">${index + 1}. ${escapeHtmlStr(entry.file.name)}</div>
                <div class="pdf-card-meta"><span>${formatBytes(entry.file.size)}</span></div>
            </div>
            <div class="pdf-card-actions">
                <div>
                    <button type="button" class="card-btn" onclick="moveImg(${index}, -1)" ${index === 0 ? "disabled" : ""}>&larr;</button>
                    <button type="button" class="card-btn" onclick="moveImg(${index}, 1)" ${index === imgToPdfList.length - 1 ? "disabled" : ""}>&rarr;</button>
                </div>
                <button type="button" class="card-btn card-btn-danger" onclick="removeImg(${index})">&#10005;</button>
            </div>
        `;
        grid.appendChild(card);
    });
}

function moveImg(idx, delta) {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= imgToPdfList.length) return;
    const item = imgToPdfList.splice(idx, 1)[0];
    imgToPdfList.splice(newIdx, 0, item);
    renderImgToPdfCards();
}

function removeImg(idx) {
    const removed = imgToPdfList.splice(idx, 1)[0];
    if (removed && removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
    renderImgToPdfCards();
}

function clearImgToPdfFiles() {
    imgToPdfList.forEach((entry) => {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    });
    imgToPdfList = [];
    imgToPdfOutputBlob = null;
    renderImgToPdfCards();
    document.getElementById("img-to-pdf-result").style.display = "none";
}

async function embedAnyImageIntoPdfDoc(pdfDoc, file) {
    const bytes = await readFileAsUint8Array(file);
    const mime = (file.type || "").toLowerCase();
    if (mime === "image/jpeg" || /\.(jpg|jpeg)$/i.test(file.name)) {
        return await pdfDoc.embedJpg(bytes);
    }
    if (mime === "image/png" || /\.png$/i.test(file.name)) {
        return await pdfDoc.embedPng(bytes);
    }
    // Convert WEBP/BMP/other formats to PNG via canvas
    const img = await loadImageFromFile(file);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const pngBlob = await canvasToBlob(canvas, "image/png");
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    return await pdfDoc.embedPng(pngBytes);
}

async function executeImgToPdf() {
    if (imgToPdfList.length === 0) {
        showToast("Add at least 1 image.", true);
        return;
    }

    const btn = document.getElementById("btn-do-img-to-pdf");
    setButtonLoading(btn, true, "Creating PDF...", "Generate PDF \u2192");

    try {
        const { PDFDocument } = window.PDFLib;
        const pdfDoc = await PDFDocument.create();
        const fitA4 = document.getElementById("img-to-pdf-fit-a4").checked;
        const A4_W = 595.28;
        const A4_H = 841.89;

        for (const entry of imgToPdfList) {
            const embedded = await embedAnyImageIntoPdfDoc(pdfDoc, entry.file);
            if (fitA4) {
                const margin = 24;
                const availW = A4_W - margin * 2;
                const availH = A4_H - margin * 2;
                const scale = Math.min(availW / embedded.width, availH / embedded.height);
                const drawW = embedded.width * scale;
                const drawH = embedded.height * scale;
                const page = pdfDoc.addPage([A4_W, A4_H]);
                page.drawImage(embedded, {
                    x: (A4_W - drawW) / 2,
                    y: (A4_H - drawH) / 2,
                    width: drawW,
                    height: drawH
                });
            } else {
                const page = pdfDoc.addPage([embedded.width, embedded.height]);
                page.drawImage(embedded, {
                    x: 0,
                    y: 0,
                    width: embedded.width,
                    height: embedded.height
                });
            }
        }

        const outBytes = await pdfDoc.save();
        imgToPdfOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        imgToPdfOutputName = imgToPdfList.length === 1
            ? `${stripExtension(imgToPdfList[0].file.name)}.pdf`
            : "images_combined.pdf";

        const resEl = document.getElementById("img-to-pdf-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDF Generated Successfully!</h3>
            <p>Assembled ${imgToPdfList.length} image(s) into <strong>${escapeHtmlStr(imgToPdfOutputName)}</strong> (${formatBytes(imgToPdfOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(imgToPdfOutputBlob, imgToPdfOutputName)">Download Assembled PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="clearImgToPdfFiles()">Convert More</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("PDF created successfully!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Creating PDF...", "Generate PDF \u2192");
    }
}

// ==========================================
// 2. IMAGE FORMAT CONVERTER (JPG, JPEG, PNG, WEBP, BMP)
// ==========================================
let imgConvFiles = [];
let imgConvOutputBlob = null;
let imgConvOutputName = "converted_images.zip";

function handleImageConverterFiles(fileList) {
    if (!fileList || fileList.length === 0) return;
    const validExtensions = ["jpg", "jpeg", "png", "webp", "bmp"];
    Array.from(fileList).forEach((file) => {
        const ext = file.name.split(".").pop().toLowerCase();
        if (validExtensions.includes(ext) || file.type.startsWith("image/")) {
            imgConvFiles.push({ file, previewUrl: URL.createObjectURL(file) });
        }
    });
    renderImageConverterWorkspace();
}

function renderImageConverterWorkspace() {
    if (imgConvFiles.length === 0) {
        document.getElementById("img-conv-workspace").style.display = "none";
        document.getElementById("img-conv-dropzone").style.display = "block";
        return;
    }

    document.getElementById("img-conv-dropzone").style.display = "none";
    document.getElementById("img-conv-workspace").style.display = "block";
    document.getElementById("img-conv-count").textContent = `${imgConvFiles.length} image${imgConvFiles.length > 1 ? "s" : ""} selected`;

    const container = document.getElementById("img-conv-cards-list");
    container.innerHTML = "";

    imgConvFiles.forEach((entry, idx) => {
        const file = entry.file;
        const ext = file.name.split(".").pop().toUpperCase();
        const card = document.createElement("div");
        card.className = "file-card";
        card.innerHTML = `
            <div class="card-thumb" style="height:120px; overflow:hidden; display:flex; align-items:center; justify-content:center; background:var(--bg-card-hover); border-radius:4px; margin-bottom:10px;">
                <img src="${entry.previewUrl}" alt="${escapeHtmlStr(file.name)}" style="max-height:100%; max-width:100%; object-fit:contain;">
            </div>
            <div class="card-details">
                <span class="card-name" title="${escapeHtmlStr(file.name)}">${escapeHtmlStr(file.name)}</span>
                <div class="card-meta">
                    <span class="badge badge-light">${escapeHtmlStr(ext)}</span>
                    <span class="badge">${formatBytes(file.size)}</span>
                </div>
            </div>
            <div class="card-actions" style="margin-top:10px;">
                <button type="button" class="btn btn-outline btn-sm" onclick="removeImageConverterFile(${idx})">✕ Remove</button>
            </div>
        `;
        container.appendChild(card);
    });
}

function removeImageConverterFile(index) {
    const removed = imgConvFiles.splice(index, 1)[0];
    if (removed && removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
    renderImageConverterWorkspace();
}

function clearImageConverterFiles() {
    imgConvFiles.forEach((entry) => {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
    });
    imgConvFiles = [];
    imgConvOutputBlob = null;
    renderImageConverterWorkspace();
    document.getElementById("img-conv-result").style.display = "none";
}

// Pure JS 24-bit BMP encoder for lossless BMP export across all browsers
function canvasToBmpBlob(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.getImageData(0, 0, w, h).data;
    const rowSize = Math.floor((24 * w + 31) / 32) * 4;
    const pixelArraySize = rowSize * h;
    const fileSize = 54 + pixelArraySize;
    const buffer = new ArrayBuffer(fileSize);
    const view = new DataView(buffer);

    // BITMAPFILEHEADER
    view.setUint8(0, 0x42); // 'B'
    view.setUint8(1, 0x4d); // 'M'
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 54, true);

    // BITMAPINFOHEADER
    view.setUint32(14, 40, true);
    view.setInt32(18, w, true);
    view.setInt32(22, h, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    view.setUint32(34, pixelArraySize, true);

    let offset = 54;
    for (let y = h - 1; y >= 0; y--) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const a = imgData[idx + 3] / 255;
            const r = Math.round(imgData[idx] * a + 255 * (1 - a));
            const g = Math.round(imgData[idx + 1] * a + 255 * (1 - a));
            const b = Math.round(imgData[idx + 2] * a + 255 * (1 - a));
            view.setUint8(offset + x * 3, b);
            view.setUint8(offset + x * 3 + 1, g);
            view.setUint8(offset + x * 3 + 2, r);
        }
        offset += rowSize;
    }

    return new Blob([buffer], { type: "image/bmp" });
}

async function convertSingleImage(file, targetFmt, qualityPct) {
    const img = await loadImageFromFile(file);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");

    if (targetFmt === "jpg" || targetFmt === "jpeg" || targetFmt === "bmp") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);

    let blob;
    const q = Math.max(0.1, Math.min(1, qualityPct / 100));
    if (targetFmt === "bmp") {
        blob = canvasToBmpBlob(canvas);
    } else if (targetFmt === "png") {
        blob = await canvasToBlob(canvas, "image/png");
    } else if (targetFmt === "webp") {
        blob = await canvasToBlob(canvas, "image/webp", q);
    } else {
        blob = await canvasToBlob(canvas, "image/jpeg", q);
    }

    return {
        name: `${stripExtension(file.name)}.${targetFmt}`,
        blob
    };
}

async function executeImageConverter() {
    if (imgConvFiles.length === 0) {
        showToast("Please select at least one image to convert.", true);
        return;
    }

    const btn = document.getElementById("btn-do-img-conv");
    setButtonLoading(btn, true, "Converting Images...", "Convert Images \u2192");

    try {
        const targetFmt = document.getElementById("img-conv-target-fmt").value.toLowerCase();
        const quality = parseInt(document.getElementById("img-conv-quality").value, 10) || 95;
        const converted = [];

        for (const entry of imgConvFiles) {
            converted.push(await convertSingleImage(entry.file, targetFmt, quality));
        }

        let isZip = false;
        if (converted.length === 1) {
            imgConvOutputBlob = converted[0].blob;
            imgConvOutputName = converted[0].name;
        } else {
            isZip = true;
            const zip = new window.JSZip();
            converted.forEach((item) => zip.file(item.name, item.blob));
            imgConvOutputBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
            imgConvOutputName = `converted_${targetFmt}_images.zip`;
        }

        const resEl = document.getElementById("img-conv-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>Images Converted to ${escapeHtmlStr(targetFmt.toUpperCase())}!</h3>
            <p>Converted <strong>${converted.length} image${converted.length > 1 ? "s" : ""}</strong> into ${isZip ? "a downloadable ZIP archive" : "a single image file"} (<strong>${formatBytes(imgConvOutputBlob.size)}</strong>).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(imgConvOutputBlob, imgConvOutputName)">Download ${isZip ? "ZIP Archive" : targetFmt.toUpperCase() + " File"}</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="clearImageConverterFiles()">Convert More Images</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Conversion complete!");
    } catch (err) {
        showToast("Conversion error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Converting Images...", "Convert Images \u2192");
    }
}

// ==========================================
// 3. BACKGROUND REMOVER (Lazy-loaded @imgly/background-removal)
// ==========================================
let removeBgFileObj = null;
let removeBgOutputBlob = null;
let removeBgOutputName = "subject_no_bg.png";
let removeBgPreviewUrl = null;
let cachedBgRemovalFn = null;

function handleRemoveBgFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
        showToast("Please select a valid image file (JPG, PNG, WEBP).", true);
        return;
    }

    removeBgFileObj = file;
    document.getElementById("remove-bg-name").textContent = file.name;
    document.getElementById("remove-bg-orig-size").textContent = "Original size: " + formatBytes(file.size);

    readFileAsDataURL(file).then((dataUrl) => {
        document.getElementById("remove-bg-preview").src = dataUrl;
        loadImageFromUrl(dataUrl).then((img) => {
            document.getElementById("remove-bg-dimensions").textContent = `Dimensions: ${img.naturalWidth} x ${img.naturalHeight} px`;
        }).catch(() => {});
    });

    document.getElementById("remove-bg-dropzone").style.display = "none";
    document.getElementById("remove-bg-workspace").style.display = "block";
    document.getElementById("remove-bg-result").style.display = "none";
    document.getElementById("remove-bg-progress-wrap").style.display = "none";
}

function resetRemoveBg() {
    removeBgFileObj = null;
    removeBgOutputBlob = null;
    if (removeBgPreviewUrl) {
        revokeManagedObjectUrl(removeBgPreviewUrl);
        removeBgPreviewUrl = null;
    }
    document.getElementById("remove-bg-workspace").style.display = "none";
    document.getElementById("remove-bg-dropzone").style.display = "block";
    document.getElementById("remove-bg-result").style.display = "none";
    document.getElementById("remove-bg-progress-wrap").style.display = "none";
}

async function loadBgRemovalModule() {
    if (cachedBgRemovalFn) return cachedBgRemovalFn;
    const mod = await import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.4.5/+esm");
    cachedBgRemovalFn = mod.default || mod.removeBackground;
    if (typeof cachedBgRemovalFn !== "function") {
        throw new Error("Background removal library failed to initialize.");
    }
    return cachedBgRemovalFn;
}

async function executeRemoveBg() {
    if (!removeBgFileObj) {
        showToast("Please select an image first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-remove-bg");
    const progWrap = document.getElementById("remove-bg-progress-wrap");
    const progLabel = document.getElementById("remove-bg-progress-label");
    const progBar = document.getElementById("remove-bg-progress-bar");

    setButtonLoading(btn, true, "Removing Background...", "Remove Background \u2192");
    progWrap.style.display = "block";
    progLabel.textContent = "Loading background removal model...";
    progBar.style.width = "10%";

    try {
        const removeBackground = await loadBgRemovalModule();
        const resultBlob = await removeBackground(removeBgFileObj, {
            progress: (key, current, total) => {
                if (total > 0) {
                    const pct = Math.min(99, Math.max(10, Math.round((current / total) * 100)));
                    progBar.style.width = `${pct}%`;
                    progLabel.textContent = key.includes("fetch") ? `Loading model (${pct}%)...` : `Processing image (${pct}%)...`;
                }
            }
        });

        progBar.style.width = "100%";
        progLabel.textContent = "Done!";

        removeBgOutputBlob = resultBlob;
        removeBgOutputName = `${stripExtension(removeBgFileObj.name)}_no_bg.png`;
        if (removeBgPreviewUrl) revokeManagedObjectUrl(removeBgPreviewUrl);
        removeBgPreviewUrl = createManagedObjectUrl(resultBlob);

        const img = await loadImageFromUrl(removeBgPreviewUrl);
        const resEl = document.getElementById("remove-bg-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>Background Removed!</h3>
            <p>Clean transparent PNG generated: <strong>${escapeHtmlStr(removeBgOutputName)}</strong> (${formatBytes(resultBlob.size)}, ${img.naturalWidth}x${img.naturalHeight}px).</p>
            <div style="margin: 20px auto; max-width: 320px; padding: 16px; border-radius: 12px; border: 1px solid var(--border-color); background: repeating-conic-gradient(#80808020 0% 25%, transparent 0% 50%) 50% / 20px 20px;">
                <img src="${removeBgPreviewUrl}" alt="Transparent PNG Preview" style="max-width: 100%; max-height: 220px; object-fit: contain;" />
            </div>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(removeBgOutputBlob, removeBgOutputName)">Download Transparent PNG</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetRemoveBg()">Process Another Image</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Background removed successfully!");
    } catch (err) {
        progWrap.style.display = "none";
        showToast("Background removal needs an internet connection the first time to load its model: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Removing Background...", "Remove Background \u2192");
    }
}
