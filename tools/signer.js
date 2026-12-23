// Slyce Tool: Sign PDF, Edit PDF Studio, Watermark, Page Numbers & Protect PDF (Client-Side via pdf-lib + PDF.js)

// ==========================================
// 1. PROTECT PDF (Password Encryption via @cantoo/pdf-lib)
// ==========================================
let protectCurrentFile = null;
let protectOutputBlob = null;
let protectOutputName = "protected.pdf";

async function handleProtectFile(file) {
    if (!file) return;
    try {
        showToast("Analyzing file...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is already password-protected.", true);
            return;
        }
        protectCurrentFile = info;
        document.getElementById("protect-dropzone").style.display = "none";
        document.getElementById("protect-workspace").style.display = "block";
        document.getElementById("protect-result").style.display = "none";
        document.getElementById("protect-filename").textContent = info.name;
        document.getElementById("protect-pages").textContent = `${info.pageCount} pages`;
        document.getElementById("protect-size").textContent = info.size_formatted;
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function resetProtect() {
    protectCurrentFile = null;
    protectOutputBlob = null;
    document.getElementById("protect-password").value = "";
    document.getElementById("protect-workspace").style.display = "none";
    document.getElementById("protect-dropzone").style.display = "block";
    document.getElementById("protect-result").style.display = "none";
}

async function executeProtect() {
    if (!protectCurrentFile) {
        showToast("Please select a PDF first.", true);
        return;
    }
    const pwd = document.getElementById("protect-password").value.trim();
    if (!pwd) {
        showToast("Please enter an encryption password.", true);
        return;
    }

    const btn = document.getElementById("btn-do-protect");
    setButtonLoading(btn, true, "Encrypting...", "Encrypt Document \u2192");

    try {
        const { PDFDocument, PDFHeader } = window.PDFLib;
        const pdfDoc = await PDFDocument.load(protectCurrentFile.bytes, { ignoreEncryption: true });

        if (typeof pdfDoc.encrypt !== "function") {
            throw new Error("PDF encryption module is unavailable.");
        }

        // Ensure header supports AES encryption (1.7)
        if (PDFHeader && typeof PDFHeader.forVersion === "function") {
            const ver = pdfDoc.context.header.getVersionString();
            if (ver === "1.0" || ver === "1.1" || ver === "1.2" || ver === "1.3" || ver === "1.4" || ver === "1.5") {
                pdfDoc.context.header = PDFHeader.forVersion(1, 7);
            }
        }

        const allowPrinting = document.getElementById("protect-allow-print").checked;
        const allowCopying = document.getElementById("protect-allow-copy").checked;

        pdfDoc.encrypt({
            userPassword: pwd,
            ownerPassword: `${pwd}_admin`,
            permissions: {
                printing: allowPrinting ? "highResolution" : false,
                copying: allowCopying,
                contentAccessibility: true,
                modifying: false,
                annotating: false,
                fillingForms: false,
                documentAssembly: false
            }
        });

        const outBytes = await pdfDoc.save({ useObjectStreams: false });
        protectOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        protectOutputName = `${stripExtension(protectCurrentFile.name)}_protected.pdf`;

        const resEl = document.getElementById("protect-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDF Encrypted Successfully!</h3>
            <p>Protected <strong>${escapeHtmlStr(protectOutputName)}</strong> with password encryption (${formatBytes(protectOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(protectOutputBlob, protectOutputName)">Download Protected PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetProtect()">Protect Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Document encrypted!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Encrypting...", "Encrypt Document \u2192");
    }
}

// ==========================================
// 1b. UNLOCK PDF & OPTIONAL LOCAL PASSWORD LOG
// ==========================================
const UNLOCK_LOG_KEY = "slyce_unlock_log";
let unlockCurrentFile = null;
let unlockOutputBlob = null;
let unlockOutputName = "unlocked.pdf";

function setSecuritySubtab(tab) {
    const isUnlock = tab === "unlock";
    const btnProtect = document.getElementById("btn-subtab-protect");
    const btnUnlock = document.getElementById("btn-subtab-unlock");
    const panelProtect = document.getElementById("subtab-panel-protect");
    const panelUnlock = document.getElementById("subtab-panel-unlock");
    if (btnProtect) btnProtect.classList.toggle("active", !isUnlock);
    if (btnUnlock) btnUnlock.classList.toggle("active", isUnlock);
    if (panelProtect) panelProtect.style.display = isUnlock ? "none" : "block";
    if (panelUnlock) panelUnlock.style.display = isUnlock ? "block" : "none";
}

async function handleUnlockFile(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
        showToast("Please select a valid PDF file.", true);
        return;
    }

    try {
        showToast("Analyzing file...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        unlockCurrentFile = info;

        document.getElementById("unlock-dropzone").style.display = "none";
        document.getElementById("unlock-workspace").style.display = "block";
        document.getElementById("unlock-result").style.display = "none";
        document.getElementById("unlock-filename").textContent = info.name;
        document.getElementById("unlock-size").textContent = info.size_formatted;

        const pwInput = document.getElementById("unlock-password");
        const pwError = document.getElementById("unlock-pw-error");
        const saveLogCb = document.getElementById("unlock-save-log");
        pwInput.value = "";
        pwInput.type = "password";
        pwInput.classList.remove("input-error");
        pwError.style.display = "none";
        pwError.textContent = "";
        document.getElementById("btn-toggle-unlock-pw").textContent = "Show";
        if (saveLogCb) saveLogCb.checked = false;

        if (!info.needsPassword) {
            pwError.textContent = "No open password detected. You can still unlock to clear restrictions.";
            pwError.style.color = "var(--text-muted)";
            pwError.style.display = "block";
        } else {
            pwError.style.color = "";
            setTimeout(() => pwInput.focus(), 80);
        }
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function toggleUnlockPasswordVisibility() {
    const pwInput = document.getElementById("unlock-password");
    const toggleBtn = document.getElementById("btn-toggle-unlock-pw");
    if (!pwInput || !toggleBtn) return;
    if (pwInput.type === "password") {
        pwInput.type = "text";
        toggleBtn.textContent = "Hide";
    } else {
        pwInput.type = "password";
        toggleBtn.textContent = "Show";
    }
}

function resetUnlock() {
    unlockCurrentFile = null;
    unlockOutputBlob = null;
    const pwInput = document.getElementById("unlock-password");
    const pwError = document.getElementById("unlock-pw-error");
    const saveLogCb = document.getElementById("unlock-save-log");
    if (pwInput) {
        pwInput.value = "";
        pwInput.classList.remove("input-error");
    }
    if (pwError) {
        pwError.style.display = "none";
        pwError.textContent = "";
        pwError.style.color = "";
    }
    if (saveLogCb) saveLogCb.checked = false;
    document.getElementById("unlock-workspace").style.display = "none";
    document.getElementById("unlock-dropzone").style.display = "block";
    document.getElementById("unlock-result").style.display = "none";
}

async function executeUnlock() {
    if (!unlockCurrentFile) {
        showToast("Please select a PDF first.", true);
        return;
    }

    const pwInput = document.getElementById("unlock-password");
    const pwError = document.getElementById("unlock-pw-error");
    const saveLogCb = document.getElementById("unlock-save-log");
    const password = pwInput ? pwInput.value : "";

    if (unlockCurrentFile.needsPassword && !password) {
        pwError.style.color = "";
        pwError.textContent = "Please enter the PDF password.";
        pwError.style.display = "block";
        pwInput.classList.add("input-error");
        pwInput.focus();
        return;
    }

    pwError.style.display = "none";
    pwError.textContent = "";
    pwError.style.color = "";
    pwInput.classList.remove("input-error");

    const btn = document.getElementById("btn-do-unlock");
    setButtonLoading(btn, true, "Unlocking...", "Unlock PDF \u2192");

    try {
        const { PDFDocument } = window.PDFLib;
        let pdfDoc;
        if (password) {
            pdfDoc = await PDFDocument.load(unlockCurrentFile.bytes, { password });
        } else {
            pdfDoc = await PDFDocument.load(unlockCurrentFile.bytes, { ignoreEncryption: true });
        }

        if (pdfDoc.context && pdfDoc.context.trailerInfo && pdfDoc.context.trailerInfo.Encrypt) {
            delete pdfDoc.context.trailerInfo.Encrypt;
        }

        const outBytes = await pdfDoc.save({ useObjectStreams: false });
        unlockOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        unlockOutputName = `${stripExtension(unlockCurrentFile.name)}_unlocked.pdf`;

        if (saveLogCb && saveLogCb.checked && password) {
            appendUnlockLogEntry(unlockCurrentFile.name, password);
        }

        const resEl = document.getElementById("unlock-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDF Unlocked Successfully!</h3>
            <p>Saved unrestricted copy <strong>${escapeHtmlStr(unlockOutputName)}</strong> (${formatBytes(unlockOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(unlockOutputBlob, unlockOutputName)">Download Unlocked PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetUnlock()">Unlock Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("PDF unlocked!");
    } catch (err) {
        const msg = String(err && err.message || "");
        if (/password|decrypt|encrypt/i.test(msg)) {
            pwError.style.color = "";
            pwError.textContent = "Incorrect password. Please try again.";
            pwError.style.display = "block";
            pwInput.classList.add("input-error");
            pwInput.focus();
            pwInput.select();
            showToast("Incorrect password.", true);
        } else {
            showToast("Error unlocking PDF: " + msg, true);
        }
    } finally {
        setButtonLoading(btn, false, "Unlocking...", "Unlock PDF \u2192");
    }
}

function getUnlockLogEntries() {
    try {
        const raw = localStorage.getItem(UNLOCK_LOG_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function appendUnlockLogEntry(filename, password) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const entry = {
        date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        filename: String(filename || "document.pdf"),
        password: String(password || "")
    };
    const entries = getUnlockLogEntries();
    entries.unshift(entry);
    try {
        localStorage.setItem(UNLOCK_LOG_KEY, JSON.stringify(entries));
    } catch (err) {
        showToast("Could not save log locally: " + err.message, true);
        return;
    }
    renderUnlockLog();
}

function renderUnlockLog() {
    const listEl = document.getElementById("unlock-log-list");
    const titleEl = document.getElementById("unlock-log-title");
    if (!listEl) return;

    const entries = getUnlockLogEntries();
    if (titleEl) {
        titleEl.textContent = entries.length > 0 ? `Saved Log (${entries.length})` : "Saved Log";
    }

    if (entries.length === 0) {
        listEl.innerHTML = `<div class="unlock-log-empty">No saved entries.</div>`;
        return;
    }

    const groups = new Map();
    entries.forEach((entry, idx) => {
        const dateKey = entry.date || "Unknown Date";
        if (!groups.has(dateKey)) groups.set(dateKey, []);
        groups.get(dateKey).push({ entry, idx });
    });

    let html = "";
    groups.forEach((items, dateKey) => {
        html += `<div class="unlock-log-date-group">`;
        html += `<div class="unlock-log-date">${escapeHtmlStr(dateKey)}</div>`;
        html += `<div class="unlock-log-rows">`;
        items.forEach(({ entry, idx }) => {
            html += `
                <div class="unlock-log-row">
                    <span class="unlock-log-time">${escapeHtmlStr(entry.time || "")}</span>
                    <span class="unlock-log-file" title="${escapeHtmlStr(entry.filename)}">${escapeHtmlStr(entry.filename)}</span>
                    <code class="unlock-log-pw">${escapeHtmlStr(entry.password)}</code>
                    <button type="button" class="btn btn-outline btn-sm" onclick="copyUnlockLogPassword(${idx}, this)">Copy</button>
                </div>
            `;
        });
        html += `</div></div>`;
    });
    listEl.innerHTML = html;
}

function copyUnlockLogPassword(index, btn) {
    const entries = getUnlockLogEntries();
    const entry = entries[index];
    if (!entry) return;
    const text = entry.password || "";

    const markCopied = () => {
        if (btn) {
            btn.textContent = "Copied";
            setTimeout(() => { btn.textContent = "Copy"; }, 1500);
        }
        showToast("Password copied.");
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(markCopied).catch(() => fallbackCopyText(text, markCopied));
    } else {
        fallbackCopyText(text, markCopied);
    }
}

function fallbackCopyText(text, onDone) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
        document.execCommand("copy");
        if (onDone) onDone();
    } catch (_) {
        showToast("Could not copy password.", true);
    }
    document.body.removeChild(ta);
}

function downloadUnlockLog() {
    const entries = getUnlockLogEntries();
    if (entries.length === 0) {
        showToast("No saved entries to download.", true);
        return;
    }
    const lines = entries.map((e) => `${e.date} | ${e.filename} | ${e.password}`);
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, "slyce_unlock_log.txt");
}

function clearUnlockLog() {
    if (getUnlockLogEntries().length === 0) return;
    localStorage.removeItem(UNLOCK_LOG_KEY);
    renderUnlockLog();
    showToast("Saved log cleared.");
}

document.addEventListener("DOMContentLoaded", () => {
    renderUnlockLog();
});

// ==========================================
// 2. WATERMARK PDF
// ==========================================
let watermarkCurrentFile = null;
let watermarkOutputBlob = null;
let watermarkOutputName = "watermarked.pdf";

async function handleWatermarkFile(file) {
    if (!file) return;
    try {
        showToast("Loading PDF...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        watermarkCurrentFile = info;
        document.getElementById("watermark-dropzone").style.display = "none";
        document.getElementById("watermark-workspace").style.display = "block";
        document.getElementById("watermark-result").style.display = "none";
        document.getElementById("watermark-filename").textContent = info.name;
        document.getElementById("watermark-pages").textContent = `${info.pageCount} pages`;
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function resetWatermark() {
    watermarkCurrentFile = null;
    watermarkOutputBlob = null;
    document.getElementById("watermark-workspace").style.display = "none";
    document.getElementById("watermark-dropzone").style.display = "block";
    document.getElementById("watermark-result").style.display = "none";
}

async function executeWatermark() {
    if (!watermarkCurrentFile) {
        showToast("Please select a PDF first.", true);
        return;
    }
    const text = document.getElementById("watermark-text").value.trim();
    if (!text) {
        showToast("Please enter watermark text.", true);
        return;
    }

    const btn = document.getElementById("btn-do-watermark");
    setButtonLoading(btn, true, "Watermarking...", "Apply Watermark \u2192");

    try {
        const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
        const pdfDoc = await PDFDocument.load(watermarkCurrentFile.bytes, { ignoreEncryption: true });
        const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const pages = pdfDoc.getPages();

        const angleDeg = parseInt(document.getElementById("watermark-angle").value, 10) || 0;
        const opacity = Math.max(0.05, Math.min(1, parseFloat(document.getElementById("watermark-opacity").value) || 0.25));
        const colorHex = document.getElementById("watermark-color").value;
        const c = hexToRgb01(colorHex);
        const targetIndices = parsePageRange(document.getElementById("watermark-pages-range").value.trim() || "all", pages.length);

        const rad = (angleDeg * Math.PI) / 180;
        targetIndices.forEach((idx) => {
            const page = pages[idx];
            const { width, height } = page.getSize();
            const fontSize = Math.max(24, Math.min(64, Math.round(width * 0.085)));
            const textWidth = font.widthOfTextAtSize(text, fontSize);
            const textHeight = font.heightAtSize(fontSize);

            // Center rotated text on page
            const cx = width / 2;
            const cy = height / 2;
            const x = cx - (textWidth / 2) * Math.cos(rad) + (textHeight / 3) * Math.sin(rad);
            const y = cy - (textWidth / 2) * Math.sin(rad) - (textHeight / 3) * Math.cos(rad);

            page.drawText(text, {
                x,
                y,
                size: fontSize,
                font,
                color: rgb(c.r, c.g, c.b),
                opacity,
                rotate: degrees(angleDeg)
            });
        });

        const outBytes = await pdfDoc.save();
        watermarkOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        watermarkOutputName = `${stripExtension(watermarkCurrentFile.name)}_watermarked.pdf`;

        const resEl = document.getElementById("watermark-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>Watermark Applied!</h3>
            <p>Stamped ${targetIndices.length} page(s) onto <strong>${escapeHtmlStr(watermarkOutputName)}</strong> (${formatBytes(watermarkOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(watermarkOutputBlob, watermarkOutputName)">Download Watermarked PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetWatermark()">Watermark Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Watermark applied successfully!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Watermarking...", "Apply Watermark \u2192");
    }
}

// ==========================================
// 3. ADD PAGE NUMBERS
// ==========================================
let numbersCurrentFile = null;
let numbersOutputBlob = null;
let numbersOutputName = "numbered.pdf";

async function handleNumbersFile(file) {
    if (!file) return;
    try {
        showToast("Loading PDF...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        numbersCurrentFile = info;
        document.getElementById("numbers-dropzone").style.display = "none";
        document.getElementById("numbers-workspace").style.display = "block";
        document.getElementById("numbers-result").style.display = "none";
        document.getElementById("numbers-filename").textContent = info.name;
        document.getElementById("numbers-pages").textContent = `${info.pageCount} pages`;
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function resetNumbers() {
    numbersCurrentFile = null;
    numbersOutputBlob = null;
    document.getElementById("numbers-workspace").style.display = "none";
    document.getElementById("numbers-dropzone").style.display = "block";
    document.getElementById("numbers-result").style.display = "none";
}

async function executeNumbers() {
    if (!numbersCurrentFile) {
        showToast("Please select a PDF first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-numbers");
    setButtonLoading(btn, true, "Inserting Numbers...", "Insert Page Numbers \u2192");

    try {
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const pdfDoc = await PDFDocument.load(numbersCurrentFile.bytes, { ignoreEncryption: true });
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const pages = pdfDoc.getPages();
        const total = pages.length;

        const formatStr = document.getElementById("numbers-format").value;
        const position = document.getElementById("numbers-position").value;
        const startPage = Math.max(1, parseInt(document.getElementById("numbers-start-page").value, 10) || 1);
        const startNumber = Math.max(1, parseInt(document.getElementById("numbers-start-number").value, 10) || 1);
        const fontSize = parseInt(document.getElementById("numbers-fontsize").value, 10) || 10;
        const margin = 28;
        const startIdx = startPage - 1;
        let numberedCount = 0;

        for (let i = startIdx; i < total; i++) {
            const page = pages[i];
            const { width, height } = page.getSize();
            const n = startNumber + (i - startIdx);
            const label = formatStr.replace("{n}", String(n)).replace("{total}", String(total));
            const textW = font.widthOfTextAtSize(label, fontSize);

            let x = (width - textW) / 2;
            if (position.includes("left")) x = margin;
            else if (position.includes("right")) x = width - margin - textW;

            const y = position.includes("top") ? height - margin - fontSize : margin;

            page.drawText(label, {
                x,
                y,
                size: fontSize,
                font,
                color: rgb(0.28, 0.33, 0.41)
            });
            numberedCount++;
        }

        const outBytes = await pdfDoc.save();
        numbersOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        numbersOutputName = `${stripExtension(numbersCurrentFile.name)}_numbered.pdf`;

        const resEl = document.getElementById("numbers-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>Page Numbers Inserted!</h3>
            <p>Numbered ${numberedCount} page(s) in <strong>${escapeHtmlStr(numbersOutputName)}</strong> (${formatBytes(numbersOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(numbersOutputBlob, numbersOutputName)">Download Numbered PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetNumbers()">Add Numbers to Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Page numbers inserted successfully!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Inserting Numbers...", "Insert Page Numbers \u2192");
    }
}

// ==========================================
// 4. SIGN PDF (Draw, Type, Upload + Pointer Drag/Resize)
// ==========================================
let signCurrentFile = null;
let signPdfJsDoc = null;
let signCurrentPage = 0;
let signTotalPages = 1;
let signActiveTab = "draw";
let signInkColor = "#000000";
let signTypeColor = "#000000";
let signSelectedFont = "'Segoe Script', 'Brush Script MT', cursive";
let signDrawCanvas = null;
let signDrawCtx = null;
let signUploadedRawDataUrl = null;
let signUploadedDataUrl = null;
let signPlacedStamp = null;
let signOutputBlob = null;
let signOutputName = "signed.pdf";
let signStampListenersBound = false;

async function handleSignFile(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
        showToast("Please select a valid PDF file to sign.", true);
        return;
    }

    try {
        showToast("Loading PDF for signing...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        if (signPdfJsDoc) await signPdfJsDoc.destroy();
        signCurrentFile = info;
        signPdfJsDoc = await openPdfJsDocument(info.bytes);
        signCurrentPage = 0;
        signTotalPages = signPdfJsDoc.numPages;
        signPlacedStamp = null;

        document.getElementById("sign-dropzone").style.display = "none";
        document.getElementById("sign-workspace").style.display = "block";
        document.getElementById("sign-result").style.display = "none";
        document.getElementById("sign-stamp-element").style.display = "none";
        document.getElementById("btn-clear-sig-stamp").style.display = "none";

        await loadSignPageImage(0);
        setupSignCanvas();
        if (!signStampListenersBound) {
            setupSignStampDraggable();
            signStampListenersBound = true;
        }
        showToast("Document loaded. Click 'Create / Choose Signature' to sign!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

async function loadSignPageImage(pageIndex) {
    if (!signPdfJsDoc) return;
    signCurrentPage = Math.max(0, Math.min(pageIndex, signTotalPages - 1));
    document.getElementById("sign-page-status").textContent = `Page ${signCurrentPage + 1} of ${signTotalPages}`;

    try {
        const rendered = await renderPdfPageToDataUrl(signPdfJsDoc, signCurrentPage + 1, {
            scale: 1.5,
            format: "image/jpeg",
            quality: 0.9
        });
        document.getElementById("sign-bg-image").src = rendered.dataUrl;

        const stampEl = document.getElementById("sign-stamp-element");
        stampEl.style.display = (signPlacedStamp && signPlacedStamp.pageIndex === signCurrentPage) ? "flex" : "none";
    } catch (err) {
        showToast("Failed to render page: " + err.message, true);
    }
}

function changeSignPage(delta) {
    const next = signCurrentPage + delta;
    if (next >= 0 && next < signTotalPages) loadSignPageImage(next);
}

function setupSignCanvas() {
    signDrawCanvas = document.getElementById("sign-draw-canvas");
    if (!signDrawCanvas) return;
    signDrawCtx = signDrawCanvas.getContext("2d");
    signDrawCtx.strokeStyle = signInkColor;
    signDrawCtx.lineWidth = 2.6;
    signDrawCtx.lineCap = "round";
    signDrawCtx.lineJoin = "round";

    let drawing = false;
    let lastX = 0;
    let lastY = 0;

    function getPos(e) {
        const rect = signDrawCanvas.getBoundingClientRect();
        const scaleX = signDrawCanvas.width / Math.max(1, rect.width);
        const scaleY = signDrawCanvas.height / Math.max(1, rect.height);
        return {
            x: (e.clientX - rect.left) * scaleX,
            y: (e.clientY - rect.top) * scaleY
        };
    }

    signDrawCanvas.onpointerdown = (e) => {
        e.preventDefault();
        drawing = true;
        signDrawCanvas.setPointerCapture(e.pointerId);
        const pos = getPos(e);
        lastX = pos.x;
        lastY = pos.y;
    };

    signDrawCanvas.onpointermove = (e) => {
        if (!drawing) return;
        e.preventDefault();
        const pos = getPos(e);
        signDrawCtx.strokeStyle = signInkColor;
        signDrawCtx.beginPath();
        signDrawCtx.moveTo(lastX, lastY);
        signDrawCtx.lineTo(pos.x, pos.y);
        signDrawCtx.stroke();
        lastX = pos.x;
        lastY = pos.y;
    };

    const endDraw = () => {
        drawing = false;
    };
    signDrawCanvas.onpointerup = endDraw;
    signDrawCanvas.onpointercancel = endDraw;
}

function clearSignDrawCanvas() {
    if (signDrawCtx && signDrawCanvas) {
        signDrawCtx.clearRect(0, 0, signDrawCanvas.width, signDrawCanvas.height);
    }
}

function setSignInkColor(color) {
    signInkColor = color;
    if (signDrawCtx) signDrawCtx.strokeStyle = color;
    document.querySelectorAll(".sig-color-btn").forEach((btn) => {
        const t = btn.getAttribute("title");
        btn.classList.toggle("active",
            (color === "#000000" && t === "Black") ||
            (color === "#0b3b95" && t === "Blue") ||
            (color === "#b91c1c" && t === "Red")
        );
    });
}

function openSignatureCreationModal() {
    document.getElementById("sign-creation-modal").style.display = "flex";
    setTimeout(() => setupSignCanvas(), 60);
}

function closeSignatureCreationModal() {
    document.getElementById("sign-creation-modal").style.display = "none";
}

function setSignTab(tab) {
    signActiveTab = tab;
    document.querySelectorAll(".sign-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
    document.querySelectorAll(".sign-tab-content").forEach((c) => {
        c.style.display = c.id === `sign-tab-${tab}` ? "block" : "none";
    });
}

function setSignFont(el, font) {
    signSelectedFont = font;
    document.querySelectorAll(".sig-font-item").forEach((item) => item.classList.remove("active"));
    el.classList.add("active");
}

function setSignTypeColor(color) {
    signTypeColor = color;
    document.querySelectorAll(".sig-type-color-btn").forEach((btn) => {
        const t = btn.getAttribute("title");
        btn.classList.toggle("active",
            (color === "#000000" && t === "Black") ||
            (color === "#0b3b95" && t === "Blue") ||
            (color === "#b91c1c" && t === "Red")
        );
    });
    document.querySelectorAll(".font-preview").forEach((fp) => {
        fp.style.color = color;
    });
}

function updateTypedSignaturePreview() {
    const text = document.getElementById("sign-type-input").value.trim() || "John Doe";
    document.querySelectorAll(".font-preview").forEach((fp) => {
        fp.textContent = text;
    });
}

function handleSignatureImageUpload(file) {
    if (!file) return;
    readFileAsDataURL(file).then((dataUrl) => {
        signUploadedRawDataUrl = dataUrl;
        signUploadedDataUrl = dataUrl;
        document.getElementById("sign-upload-preview-box").style.display = "block";
        toggleSignUploadTransparency();
    });
}

function toggleSignUploadTransparency() {
    if (!signUploadedRawDataUrl) return;
    const isTrans = document.getElementById("sign-upload-transparency").checked;
    const previewImg = document.getElementById("sign-upload-preview-img");
    if (!isTrans) {
        signUploadedDataUrl = signUploadedRawDataUrl;
        previewImg.src = signUploadedDataUrl;
        return;
    }

    loadImageFromUrl(signUploadedRawDataUrl).then((img) => {
        const can = document.createElement("canvas");
        can.width = img.naturalWidth || img.width;
        can.height = img.naturalHeight || img.height;
        const ctx = can.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, can.width, can.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
            if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225) {
                d[i + 3] = 0;
            }
        }
        ctx.putImageData(imgData, 0, 0);
        signUploadedDataUrl = can.toDataURL("image/png");
        previewImg.src = signUploadedDataUrl;
    });
}

function generateTypedSignatureDataUrl() {
    const text = document.getElementById("sign-type-input").value.trim() || "John Doe";
    const can = document.createElement("canvas");
    can.width = 520;
    can.height = 150;
    const ctx = can.getContext("2d");
    ctx.clearRect(0, 0, can.width, can.height);
    ctx.fillStyle = signTypeColor;
    const isItalic = signSelectedFont.startsWith("italic ");
    const family = isItalic ? signSelectedFont.slice(7) : signSelectedFont;
    ctx.font = `${isItalic ? "italic " : ""}54px ${family}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText(text, can.width / 2, can.height / 2);
    return can.toDataURL("image/png");
}

function applySignatureToStage() {
    let sigDataUrl = null;
    if (signActiveTab === "draw") {
        if (!signDrawCanvas) return;
        sigDataUrl = signDrawCanvas.toDataURL("image/png");
    } else if (signActiveTab === "type") {
        sigDataUrl = generateTypedSignatureDataUrl();
    } else if (signActiveTab === "upload") {
        if (!signUploadedDataUrl) {
            showToast("Please upload a signature image first.", true);
            return;
        }
        sigDataUrl = signUploadedDataUrl;
    }

    if (!sigDataUrl) return;
    const stampEl = document.getElementById("sign-stamp-element");
    document.getElementById("sign-stamp-img").src = sigDataUrl;
    stampEl.style.display = "flex";
    stampEl.style.left = "40px";
    stampEl.style.top = "40px";
    stampEl.style.width = "180px";
    stampEl.style.height = "75px";

    signPlacedStamp = {
        dataUrl: sigDataUrl,
        pageIndex: signCurrentPage,
        left: 40,
        top: 40,
        width: 180,
        height: 75
    };

    document.getElementById("btn-clear-sig-stamp").style.display = "inline-block";
    closeSignatureCreationModal();
    showToast("Signature placed! Drag to position or resize.");
}

function removeSignatureStamp() {
    signPlacedStamp = null;
    document.getElementById("sign-stamp-element").style.display = "none";
    document.getElementById("btn-clear-sig-stamp").style.display = "none";
}

function setupSignStampDraggable() {
    const stamp = document.getElementById("sign-stamp-element");
    const handle = stamp.querySelector(".sign-stamp-handle");
    const stage = document.getElementById("sign-stage");

    handle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startY = e.clientY;
        const startW = stamp.offsetWidth;
        const startH = stamp.offsetHeight;

        const onMove = (ev) => {
            const newW = Math.max(60, startW + (ev.clientX - startX));
            const newH = Math.max(30, startH + (ev.clientY - startY));
            stamp.style.width = `${newW}px`;
            stamp.style.height = `${newH}px`;
            if (signPlacedStamp) {
                signPlacedStamp.width = newW;
                signPlacedStamp.height = newH;
            }
        };
        const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
    });

    stamp.addEventListener("pointerdown", (e) => {
        if (e.target === handle || e.target.classList.contains("sign-stamp-del")) return;
        e.preventDefault();
        const startX = e.clientX;
        const startY = e.clientY;
        const startLeft = stamp.offsetLeft;
        const startTop = stamp.offsetTop;

        const onMove = (ev) => {
            const maxL = Math.max(0, stage.clientWidth - stamp.offsetWidth);
            const maxT = Math.max(0, stage.clientHeight - stamp.offsetHeight);
            const newL = Math.max(0, Math.min(maxL, startLeft + (ev.clientX - startX)));
            const newT = Math.max(0, Math.min(maxT, startTop + (ev.clientY - startY)));
            stamp.style.left = `${newL}px`;
            stamp.style.top = `${newT}px`;
            if (signPlacedStamp) {
                signPlacedStamp.left = newL;
                signPlacedStamp.top = newT;
            }
        };
        const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
    });
}

function resetSignTool() {
    if (signPdfJsDoc) {
        signPdfJsDoc.destroy();
        signPdfJsDoc = null;
    }
    signCurrentFile = null;
    signPlacedStamp = null;
    signOutputBlob = null;
    document.getElementById("sign-workspace").style.display = "none";
    document.getElementById("sign-dropzone").style.display = "block";
    document.getElementById("sign-result").style.display = "none";
}

async function executeSignPdf() {
    if (!signCurrentFile || !signPlacedStamp) {
        showToast("Please create and place a signature on the document first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-sign");
    setButtonLoading(btn, true, "Signing PDF...", "Sign & Download PDF \u2192");

    try {
        const { PDFDocument } = window.PDFLib;
        const pdfDoc = await PDFDocument.load(signCurrentFile.bytes, { ignoreEncryption: true });
        const page = pdfDoc.getPage(signPlacedStamp.pageIndex);
        const { width: pageW, height: pageH } = page.getSize();

        const bgImg = document.getElementById("sign-bg-image");
        const vpW = bgImg.clientWidth || pageW;
        const vpH = bgImg.clientHeight || pageH;

        const scaleX = pageW / vpW;
        const scaleY = pageH / vpH;
        const pdfW = signPlacedStamp.width * scaleX;
        const pdfH = signPlacedStamp.height * scaleY;
        const pdfX = signPlacedStamp.left * scaleX;
        const pdfY = pageH - (signPlacedStamp.top * scaleY) - pdfH;

        const pngBytes = dataUrlToUint8Array(signPlacedStamp.dataUrl);
        const sigImg = await pdfDoc.embedPng(pngBytes);
        page.drawImage(sigImg, { x: pdfX, y: pdfY, width: pdfW, height: pdfH });

        const outBytes = await pdfDoc.save();
        signOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        signOutputName = `${stripExtension(signCurrentFile.name)}_signed.pdf`;

        const resEl = document.getElementById("sign-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>Document Signed Successfully!</h3>
            <p>Saved signed document <strong>${escapeHtmlStr(signOutputName)}</strong> (${formatBytes(signOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(signOutputBlob, signOutputName)">Download Signed PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetSignTool()">Sign Another Document</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Signed PDF ready for download!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Signing PDF...", "Sign & Download PDF \u2192");
    }
}

// ==========================================
// 5. EDIT PDF STUDIO (Client-Side via PDF.js + pdf-lib)
// ==========================================
let editCurrentFile = null;
let editPdfJsDoc = null;
let editorCurrentPageIndex = 0;
let editorTotalPages = 1;
let editorCurrentTool = "select";
let editorZoom = 1.0;
let editorEdits = [];
let editorSelectedId = null;
let editOutputBlob = null;
let editOutputName = "edited.pdf";

let isEditorDrawing = false;
let editDrawStartX = 0;
let editDrawStartY = 0;
let editCurrentPath = [];
let editorListenersBound = false;
let editorTextLayerTask = null;
let editorUndoStacks = {};
let editorRedoStacks = {};
let editorTextHitboxes = [];
let activeInlineEditor = null;
const EDITOR_MAX_HISTORY = 50;

let sigPadCanvas = null;
let sigPadCtx = null;

let editorTextStyle = {
    font: "helv",
    fontsize: 14,
    bold: false,
    italic: false,
    color: "#000000",
    strokeWidth: 2
};

async function handleEditPdfFile(file) {
    if (!file) return;
    try {
        showToast("Opening in PDF Studio...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        if (editPdfJsDoc) await editPdfJsDoc.destroy();
        editCurrentFile = info;
        editPdfJsDoc = await openPdfJsDocument(info.bytes);
        editorTotalPages = editPdfJsDoc.numPages;
        editorCurrentPageIndex = 0;
        editorEdits = [];
        editorUndoStacks = {};
        editorRedoStacks = {};
        editorTextHitboxes = [];
        editorSelectedId = null;
        editorZoom = 1.0;
        closeInlineTextEditor();

        document.getElementById("edit-dropzone").style.display = "none";
        document.getElementById("edit-workspace").style.display = "block";
        document.getElementById("edit-result").style.display = "none";

        if (!editorListenersBound) {
            initEditorCanvasListeners();
            initSignaturePad();
            initEditorKeyboardShortcuts();
            editorListenersBound = true;
        }
        updateUndoRedoButtons();
        await loadEditorPage(0);
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

async function loadEditorPage(pageIndex) {
    if (!editPdfJsDoc) return;
    try {
        editorCurrentPageIndex = Math.max(0, Math.min(pageIndex, editorTotalPages - 1));
        document.getElementById("editor-page-status").textContent = `Page ${editorCurrentPageIndex + 1} of ${editorTotalPages}`;
        document.getElementById("btn-editor-prev-page").disabled = editorCurrentPageIndex === 0;
        document.getElementById("btn-editor-next-page").disabled = editorCurrentPageIndex === editorTotalPages - 1;

        const rendered = await renderPdfPageToDataUrl(editPdfJsDoc, editorCurrentPageIndex + 1, {
            scale: 1.5,
            format: "image/jpeg",
            quality: 0.9
        });

        const wrapper = document.getElementById("editor-page-wrapper");
        wrapper.style.width = `${rendered.pixelWidth}px`;
        wrapper.style.height = `${rendered.pixelHeight}px`;

        const bgImg = document.getElementById("editor-bg-image");
        bgImg.src = rendered.dataUrl;

        const canvas = document.getElementById("editor-canvas");
        canvas.width = rendered.pixelWidth;
        canvas.height = rendered.pixelHeight;

        closeInlineTextEditor();
        await renderEditorTextLayer(editorCurrentPageIndex + 1, 1.5);
        syncEditorTextLayerInteraction();
        updateUndoRedoButtons();

        redrawCanvasEdits();
        renderDomEdits();
    } catch (err) {
        showToast("Failed to load page: " + err.message, true);
    }
}

async function renderEditorTextLayer(pageNumber1Based, scale = 1.5) {
    const textLayerEl = document.getElementById("editor-text-layer");
    if (!textLayerEl || !editPdfJsDoc || !window.pdfjsLib || typeof window.pdfjsLib.renderTextLayer !== "function") {
        return;
    }

    if (editorTextLayerTask && typeof editorTextLayerTask.cancel === "function") {
        try {
            editorTextLayerTask.cancel();
        } catch (_) {}
        editorTextLayerTask = null;
    }

    textLayerEl.innerHTML = "";
    const page = await editPdfJsDoc.getPage(pageNumber1Based);
    const viewport = page.getViewport({ scale });
    textLayerEl.style.setProperty("--scale-factor", String(viewport.scale));

    const textContent = await page.getTextContent();
    buildEditorTextHitboxes(textContent, viewport, pageNumber1Based - 1);

    const task = window.pdfjsLib.renderTextLayer({
        textContentSource: textContent,
        container: textLayerEl,
        viewport
    });
    editorTextLayerTask = task;

    try {
        await task.promise;
    } catch (err) {
        // Ignore cancellation errors when switching pages quickly
        if (err && err.name !== "RenderingCancelledException") {
            console.warn("Text layer render warning:", err.message);
        }
    } finally {
        if (editorTextLayerTask === task) {
            editorTextLayerTask = null;
        }
    }
}

function detectPdfFontMeta(fontName, styles) {
    const style = (styles && fontName && styles[fontName]) || {};
    const combined = `${fontName || ""} ${style.fontFamily || ""}`;
    let font = "helv";
    if (/courier|mono|consolas/i.test(combined)) font = "courier";
    else if (/\bserif\b|times|georgia|garamond/i.test(combined) && !/sans-serif/i.test(combined)) font = "times";
    const bold = /bold|black|heavy|semibold/i.test(combined);
    const italic = /italic|oblique/i.test(combined);
    return { font, bold, italic };
}

function buildEditorTextHitboxes(textContent, viewport, pageIndex) {
    const layer = document.getElementById("editor-hitboxes-layer");
    if (!layer) return;
    layer.innerHTML = "";
    editorTextHitboxes = [];

    const items = (textContent && textContent.items) || [];
    const styles = (textContent && textContent.styles) || {};
    const pad = 2;
    const canvasW = Math.max(1, Math.floor(viewport.width));
    const canvasH = Math.max(1, Math.floor(viewport.height));

    items.forEach((item, idx) => {
        const str = item && typeof item.str === "string" ? item.str : "";
        if (!str.trim()) return;

        const tx = window.pdfjsLib.Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.max(
            6,
            Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || Math.abs((item.height || 10) * viewport.scale)
        );
        const baselineX = tx[4];
        const baselineY = tx[5];
        const rawW = Math.max(10, (item.width || str.length * fontHeight * 0.45) * viewport.scale);

        const boxX = Math.max(0, baselineX - pad);
        const boxY = Math.max(0, baselineY - fontHeight - pad);
        const boxW = Math.min(canvasW - boxX, rawW + pad * 2);
        const boxH = Math.min(canvasH - boxY, fontHeight * 1.24 + pad * 2);

        const { font, bold, italic } = detectPdfFontMeta(item.fontName, styles);
        const sourceKey = `p${pageIndex}_i${idx}_${Math.round(baselineX)}_${Math.round(baselineY)}`;

        const hitbox = {
            sourceKey,
            pageIndex,
            originalText: str,
            baselineX,
            baselineY,
            fontSize: fontHeight,
            font,
            bold,
            italic,
            boxX,
            boxY,
            boxW,
            boxH,
            canvasWidth: canvasW,
            canvasHeight: canvasH
        };
        editorTextHitboxes.push(hitbox);

        const el = document.createElement("div");
        el.className = "editor-text-hitbox";
        el.dataset.sourceKey = sourceKey;
        el.style.left = `${boxX}px`;
        el.style.top = `${boxY}px`;
        el.style.width = `${boxW}px`;
        el.style.height = `${boxH}px`;
        el.title = "Click to edit text";
        el.addEventListener("click", (e) => {
            if (editorCurrentTool !== "edit-text") return;
            e.preventDefault();
            e.stopPropagation();
            openInlineTextEditor(hitbox);
        });
        layer.appendChild(el);
    });
}

function getCssFontFamilyForPdf(fontKey) {
    if (fontKey === "times") return "'Times New Roman', Times, serif";
    if (fontKey === "courier") return "'Courier New', Courier, monospace";
    return "Helvetica, Arial, sans-serif";
}

function closeInlineTextEditor() {
    if (activeInlineEditor && activeInlineEditor.el && activeInlineEditor.el.parentNode) {
        activeInlineEditor.el.parentNode.removeChild(activeInlineEditor.el);
    }
    if (activeInlineEditor && activeInlineEditor.outsideHandler) {
        document.removeEventListener("pointerdown", activeInlineEditor.outsideHandler, true);
    }
    activeInlineEditor = null;
}

function openInlineTextEditor(hitbox) {
    closeInlineTextEditor();
    const wrapper = document.getElementById("editor-page-wrapper");
    if (!wrapper) return;

    const existing = editorEdits.find(
        (e) => e.page_index === hitbox.pageIndex && e.type === "replace_text" && e.source_key === hitbox.sourceKey
    );
    const initialText = existing ? existing.text : hitbox.originalText;

    const box = document.createElement("div");
    box.className = "editor-inline-editor";
    box.style.left = `${Math.max(0, Math.min(hitbox.boxX, hitbox.canvasWidth - 180))}px`;
    box.style.top = `${Math.max(0, hitbox.boxY - 4)}px`;

    const input = document.createElement("input");
    input.type = "text";
    input.className = "editor-inline-input";
    input.value = initialText;
    input.style.fontSize = `${Math.max(11, Math.min(28, hitbox.fontSize))}px`;
    input.style.fontFamily = getCssFontFamilyForPdf(hitbox.font);
    input.style.fontWeight = hitbox.bold ? "700" : "400";
    input.style.fontStyle = hitbox.italic ? "italic" : "normal";
    input.style.width = `${Math.max(140, Math.min(hitbox.canvasWidth - 140, hitbox.boxW + 24))}px`;

    const actions = document.createElement("span");
    actions.className = "editor-inline-actions";

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "editor-inline-btn editor-inline-btn-apply";
    applyBtn.textContent = "Apply";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "editor-inline-btn";
    cancelBtn.textContent = "Cancel";

    actions.appendChild(applyBtn);
    actions.appendChild(cancelBtn);
    box.appendChild(input);
    box.appendChild(actions);
    wrapper.appendChild(box);

    let finished = false;
    const commit = () => {
        if (finished) return;
        finished = true;
        const newText = input.value;
        closeInlineTextEditor();

        // No change made
        if (newText === initialText) return;

        pushEditorUndoSnapshot(hitbox.pageIndex);

        const replacementEntry = {
            id: existing ? existing.id : `replace_${Date.now()}`,
            page_index: hitbox.pageIndex,
            type: "replace_text",
            source_key: hitbox.sourceKey,
            whiteout: {
                x: hitbox.boxX,
                y: hitbox.boxY,
                width: hitbox.boxW,
                height: hitbox.boxH
            },
            text: newText,
            baseline_x: hitbox.baselineX,
            baseline_y: hitbox.baselineY,
            fontsize: hitbox.fontSize,
            font: hitbox.font,
            bold: hitbox.bold,
            italic: hitbox.italic,
            color: editorTextStyle.color || "#000000",
            canvas_width: hitbox.canvasWidth,
            canvas_height: hitbox.canvasHeight
        };

        if (existing) {
            const idx = editorEdits.findIndex((e) => e.id === existing.id);
            if (idx !== -1) editorEdits[idx] = replacementEntry;
        } else {
            editorEdits.push(replacementEntry);
        }

        redrawCanvasEdits();
        renderDomEdits();
        showToast("Text updated.");
    };

    const cancel = () => {
        if (finished) return;
        finished = true;
        closeInlineTextEditor();
    };

    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            commit();
        } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
        }
    });

    applyBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        commit();
    });
    cancelBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
    });

    const outsideHandler = (e) => {
        if (!box.contains(e.target)) {
            commit();
        }
    };
    activeInlineEditor = { el: box, outsideHandler };
    setTimeout(() => {
        if (activeInlineEditor && activeInlineEditor.outsideHandler === outsideHandler) {
            document.addEventListener("pointerdown", outsideHandler, true);
        }
    }, 0);

    input.focus();
    input.select();
}

function syncEditorTextLayerInteraction() {
    const canvasEl = document.getElementById("editor-canvas");
    const textLayerEl = document.getElementById("editor-text-layer");
    const hitboxesEl = document.getElementById("editor-hitboxes-layer");
    const isSelectMode = editorCurrentTool === "select";
    const isEditTextMode = editorCurrentTool === "edit-text";

    // In Select and Edit Text modes, let pointer events pass straight through the drawing canvas
    if (canvasEl) {
        canvasEl.classList.toggle("canvas-passthrough", isSelectMode || isEditTextMode);
    }

    if (textLayerEl) {
        textLayerEl.classList.toggle("text-layer-disabled", !isSelectMode);
        textLayerEl.style.pointerEvents = isSelectMode ? "auto" : "none";
        textLayerEl.style.userSelect = isSelectMode ? "text" : "none";
        textLayerEl.style.webkitUserSelect = isSelectMode ? "text" : "none";
        if (!isSelectMode && window.getSelection) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && textLayerEl.contains(sel.anchorNode)) {
                sel.removeAllRanges();
            }
        }
    }

    if (hitboxesEl) {
        hitboxesEl.classList.toggle("hitboxes-disabled", !isEditTextMode);
        hitboxesEl.style.pointerEvents = isEditTextMode ? "auto" : "none";
    }

    if (!isEditTextMode) {
        closeInlineTextEditor();
    }
}

function setEditorTool(toolName) {
    editorCurrentTool = toolName;
    document.querySelectorAll(".acrobat-tool-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tool === toolName);
    });
    const canvas = document.getElementById("editor-canvas");
    if (toolName === "select") canvas.style.cursor = "default";
    else if (toolName === "text" || toolName === "edit-text") canvas.style.cursor = "text";
    else canvas.style.cursor = "crosshair";
    syncEditorTextLayerInteraction();
}

// ==========================================
// PER-PAGE UNDO / REDO HISTORY
// ==========================================
function cloneEditorEntries(list) {
    return JSON.parse(JSON.stringify(list || []));
}

function pushEditorUndoSnapshot(pageIndex = editorCurrentPageIndex) {
    if (!editorUndoStacks[pageIndex]) editorUndoStacks[pageIndex] = [];
    const currentPageEdits = editorEdits.filter((e) => e.page_index === pageIndex);
    editorUndoStacks[pageIndex].push(cloneEditorEntries(currentPageEdits));
    if (editorUndoStacks[pageIndex].length > EDITOR_MAX_HISTORY) {
        editorUndoStacks[pageIndex].shift();
    }
    editorRedoStacks[pageIndex] = [];
    updateUndoRedoButtons();
}

function applyPageEditsSnapshot(pageIndex, snapshot) {
    editorEdits = editorEdits.filter((e) => e.page_index !== pageIndex).concat(cloneEditorEntries(snapshot));
    if (editorSelectedId && !editorEdits.some((e) => e.id === editorSelectedId)) {
        editorSelectedId = null;
    }
    redrawCanvasEdits();
    renderDomEdits();
    updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
    const undoBtn = document.getElementById("btn-editor-undo");
    const redoBtn = document.getElementById("btn-editor-redo");
    const undoStack = editorUndoStacks[editorCurrentPageIndex] || [];
    const redoStack = editorRedoStacks[editorCurrentPageIndex] || [];
    if (undoBtn) undoBtn.disabled = undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = redoStack.length === 0;
}

function undoEditorAction() {
    const undoStack = editorUndoStacks[editorCurrentPageIndex];
    if (!undoStack || undoStack.length === 0) return;

    closeInlineTextEditor();
    if (!editorRedoStacks[editorCurrentPageIndex]) editorRedoStacks[editorCurrentPageIndex] = [];
    const currentSnapshot = cloneEditorEntries(editorEdits.filter((e) => e.page_index === editorCurrentPageIndex));
    editorRedoStacks[editorCurrentPageIndex].push(currentSnapshot);

    const prevSnapshot = undoStack.pop();
    applyPageEditsSnapshot(editorCurrentPageIndex, prevSnapshot);
    showToast("Undone");
}

function redoEditorAction() {
    const redoStack = editorRedoStacks[editorCurrentPageIndex];
    if (!redoStack || redoStack.length === 0) return;

    closeInlineTextEditor();
    if (!editorUndoStacks[editorCurrentPageIndex]) editorUndoStacks[editorCurrentPageIndex] = [];
    const currentSnapshot = cloneEditorEntries(editorEdits.filter((e) => e.page_index === editorCurrentPageIndex));
    editorUndoStacks[editorCurrentPageIndex].push(currentSnapshot);

    const nextSnapshot = redoStack.pop();
    applyPageEditsSnapshot(editorCurrentPageIndex, nextSnapshot);
    showToast("Redone");
}

function initEditorKeyboardShortcuts() {
    document.addEventListener("keydown", (e) => {
        const editView = document.getElementById("view-edit");
        if (!editView || !editView.classList.contains("active")) return;

        const target = e.target;
        const isTyping = target && (
            target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable
        );
        if (isTyping) return;

        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        const key = (e.key || "").toLowerCase();
        if (key === "z" && !e.shiftKey) {
            e.preventDefault();
            undoEditorAction();
        } else if ((key === "z" && e.shiftKey) || (key === "y" && !e.shiftKey)) {
            e.preventDefault();
            redoEditorAction();
        }
    });
}

function updateSelectedTextProp(prop, val) {
    editorTextStyle[prop] = prop === "fontsize" ? parseInt(val, 10) : val;
    if (editorSelectedId) {
        const item = editorEdits.find((e) => e.id === editorSelectedId);
        if (item && item.type === "text") {
            pushEditorUndoSnapshot(item.page_index);
            item[prop] = editorTextStyle[prop];
            renderDomEdits();
        }
    }
}

function toggleSelectedTextFormat(format) {
    editorTextStyle[format] = !editorTextStyle[format];
    const btn = document.getElementById(`edit-${format}-toggle`);
    if (btn) btn.classList.toggle("active", editorTextStyle[format]);
    if (editorSelectedId) {
        const item = editorEdits.find((e) => e.id === editorSelectedId);
        if (item && item.type === "text") {
            pushEditorUndoSnapshot(item.page_index);
            item[format] = editorTextStyle[format];
            renderDomEdits();
        }
    }
}

function updateSelectedColor(hex) {
    editorTextStyle.color = hex;
    if (editorSelectedId) {
        const item = editorEdits.find((e) => e.id === editorSelectedId);
        if (item) {
            pushEditorUndoSnapshot(item.page_index);
            item.color = hex;
            if (item.type === "text") renderDomEdits();
            else redrawCanvasEdits();
        }
    }
}

function updateSelectedStrokeWidth(val) {
    editorTextStyle.strokeWidth = parseInt(val, 10);
    if (editorSelectedId) {
        const item = editorEdits.find((e) => e.id === editorSelectedId);
        if (item) {
            pushEditorUndoSnapshot(item.page_index);
            item.width = editorTextStyle.strokeWidth;
            redrawCanvasEdits();
        }
    }
}

function initEditorCanvasListeners() {
    const canvas = document.getElementById("editor-canvas");
    const textLayerEl = document.getElementById("editor-text-layer");
    let lastX = 0;
    let lastY = 0;

    // Clicking empty PDF text layer in Select mode clears annotation selection without disrupting native text highlight/copy
    if (textLayerEl) {
        textLayerEl.addEventListener("pointerdown", () => {
            if (editorCurrentTool !== "select" || !editorSelectedId) return;
            editorSelectedId = null;
            document.querySelectorAll("#editor-dom-layer .selected").forEach((el) => {
                el.classList.remove("selected");
            });
        });
    }

    function getCanvasPos(e) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) / editorZoom,
            y: (e.clientY - rect.top) / editorZoom
        };
    }

    canvas.onpointerdown = (e) => {
        const pos = getCanvasPos(e);
        editDrawStartX = pos.x;
        editDrawStartY = pos.y;
        lastX = pos.x;
        lastY = pos.y;

        if (editorCurrentTool === "text") {
            spawnTextBox(pos.x, pos.y);
            return;
        }
        if (editorCurrentTool === "select") {
            editorSelectedId = null;
            renderDomEdits();
            return;
        }

        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        isEditorDrawing = true;
        if (editorCurrentTool === "pen") {
            editCurrentPath = [[pos.x, pos.y]];
        }
    };

    canvas.onpointermove = (e) => {
        if (!isEditorDrawing) return;
        e.preventDefault();
        const pos = getCanvasPos(e);
        lastX = pos.x;
        lastY = pos.y;

        const ctx = canvas.getContext("2d");
        if (editorCurrentTool === "pen") {
            editCurrentPath.push([pos.x, pos.y]);
            ctx.strokeStyle = editorTextStyle.color;
            ctx.lineWidth = editorTextStyle.strokeWidth;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.beginPath();
            const len = editCurrentPath.length;
            ctx.moveTo(editCurrentPath[len - 2][0], editCurrentPath[len - 2][1]);
            ctx.lineTo(pos.x, pos.y);
            ctx.stroke();
        } else if (["whiteout", "redact", "highlight", "rect", "line"].includes(editorCurrentTool)) {
            redrawCanvasEdits();
            const w = pos.x - editDrawStartX;
            const h = pos.y - editDrawStartY;
            if (editorCurrentTool === "whiteout") {
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(editDrawStartX, editDrawStartY, w, h);
                ctx.strokeStyle = "#cbd5e1";
                ctx.strokeRect(editDrawStartX, editDrawStartY, w, h);
            } else if (editorCurrentTool === "redact") {
                ctx.fillStyle = "#000000";
                ctx.fillRect(editDrawStartX, editDrawStartY, w, h);
            } else if (editorCurrentTool === "highlight") {
                ctx.fillStyle = "rgba(255, 235, 59, 0.42)";
                ctx.fillRect(editDrawStartX, editDrawStartY, w, h);
            } else if (editorCurrentTool === "rect") {
                ctx.strokeStyle = editorTextStyle.color;
                ctx.lineWidth = editorTextStyle.strokeWidth;
                ctx.strokeRect(editDrawStartX, editDrawStartY, w, h);
            } else if (editorCurrentTool === "line") {
                ctx.strokeStyle = editorTextStyle.color;
                ctx.lineWidth = editorTextStyle.strokeWidth;
                ctx.beginPath();
                ctx.moveTo(editDrawStartX, editDrawStartY);
                ctx.lineTo(pos.x, pos.y);
                ctx.stroke();
            }
        }
    };

    const finishDraw = () => {
        if (!isEditorDrawing) return;
        isEditorDrawing = false;
        const cw = canvas.width;
        const ch = canvas.height;

        if (editorCurrentTool === "pen" && editCurrentPath.length > 1) {
            pushEditorUndoSnapshot(editorCurrentPageIndex);
            editorEdits.push({
                id: `edit_${Date.now()}`,
                page_index: editorCurrentPageIndex,
                type: "drawing",
                points: editCurrentPath.slice(),
                color: editorTextStyle.color,
                width: editorTextStyle.strokeWidth,
                canvas_width: cw,
                canvas_height: ch
            });
            editCurrentPath = [];
        } else if (["whiteout", "redact", "highlight", "rect"].includes(editorCurrentTool)) {
            const x1 = Math.min(editDrawStartX, lastX);
            const y1 = Math.min(editDrawStartY, lastY);
            const w = Math.abs(lastX - editDrawStartX);
            const h = Math.abs(lastY - editDrawStartY);
            if (w > 5 && h > 5) {
                pushEditorUndoSnapshot(editorCurrentPageIndex);
                editorEdits.push({
                    id: `edit_${Date.now()}`,
                    page_index: editorCurrentPageIndex,
                    type: editorCurrentTool,
                    x: x1,
                    y: y1,
                    width: w,
                    height: h,
                    color: editorCurrentTool === "whiteout" ? "#ffffff" : (editorCurrentTool === "redact" ? "#000000" : (editorCurrentTool === "highlight" ? "#ffeb3b" : editorTextStyle.color)),
                    stroke_color: editorTextStyle.color,
                    stroke_width: editorTextStyle.strokeWidth,
                    canvas_width: cw,
                    canvas_height: ch
                });
            }
        } else if (editorCurrentTool === "line" && Math.hypot(lastX - editDrawStartX, lastY - editDrawStartY) > 5) {
            pushEditorUndoSnapshot(editorCurrentPageIndex);
            editorEdits.push({
                id: `edit_${Date.now()}`,
                page_index: editorCurrentPageIndex,
                type: "line",
                x1: editDrawStartX,
                y1: editDrawStartY,
                x2: lastX,
                y2: lastY,
                color: editorTextStyle.color,
                width: editorTextStyle.strokeWidth,
                canvas_width: cw,
                canvas_height: ch
            });
        }
        redrawCanvasEdits();
    };

    canvas.onpointerup = finishDraw;
    canvas.onpointercancel = finishDraw;
}

function spawnTextBox(x, y, text = "Type text here...") {
    const canvas = document.getElementById("editor-canvas");
    pushEditorUndoSnapshot(editorCurrentPageIndex);
    const editId = `text_${Date.now()}`;
    editorEdits.push({
        id: editId,
        page_index: editorCurrentPageIndex,
        type: "text",
        text,
        x,
        y,
        width: 140,
        height: 32,
        font: editorTextStyle.font,
        fontsize: editorTextStyle.fontsize,
        bold: editorTextStyle.bold,
        italic: editorTextStyle.italic,
        color: editorTextStyle.color,
        canvas_width: canvas.width,
        canvas_height: canvas.height
    });
    editorSelectedId = editId;
    renderDomEdits();
    setTimeout(() => {
        const el = document.getElementById(editId);
        if (el) {
            el.focus();
            const range = document.createRange();
            range.selectNodeContents(el);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        }
    }, 40);
}

function renderDomEdits() {
    const container = document.getElementById("editor-dom-layer");
    container.innerHTML = "";
    const pageEdits = editorEdits.filter((e) => e.page_index === editorCurrentPageIndex);

    pageEdits.forEach((item) => {
        if (item.type === "text") {
            const div = document.createElement("div");
            div.id = item.id;
            div.className = `editor-textbox ${editorSelectedId === item.id ? "selected" : ""}`;
            div.contentEditable = true;
            div.style.left = `${item.x}px`;
            div.style.top = `${item.y}px`;
            div.style.fontSize = `${item.fontsize}px`;
            div.style.color = item.color;
            div.style.fontWeight = item.bold ? "bold" : "normal";
            div.style.fontStyle = item.italic ? "italic" : "normal";
            div.style.fontFamily = item.font === "times" ? "Times New Roman, serif" : (item.font === "courier" ? "Courier, monospace" : "Helvetica, sans-serif");
            div.textContent = item.text;

            let textEditSnapshotted = false;
            div.onfocus = () => { textEditSnapshotted = false; };
            div.oninput = () => {
                if (!textEditSnapshotted) {
                    pushEditorUndoSnapshot(item.page_index);
                    textEditSnapshotted = true;
                }
                item.text = div.textContent;
                item.width = div.offsetWidth;
                item.height = div.offsetHeight;
            };

            div.onpointerdown = (e) => {
                e.stopPropagation();
                editorSelectedId = item.id;
                const startX = e.clientX;
                const startY = e.clientY;
                const origL = item.x;
                const origT = item.y;
                let moved = false;

                const onMove = (ev) => {
                    const dx = (ev.clientX - startX) / editorZoom;
                    const dy = (ev.clientY - startY) / editorZoom;
                    if (!moved && Math.hypot(dx, dy) > 2) {
                        pushEditorUndoSnapshot(item.page_index);
                        moved = true;
                    }
                    if (!moved) return;
                    item.x = Math.max(0, origL + dx);
                    item.y = Math.max(0, origT + dy);
                    div.style.left = `${item.x}px`;
                    div.style.top = `${item.y}px`;
                };
                const onUp = () => {
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onUp);
                };
                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", onUp);
            };
            container.appendChild(div);
        } else if (item.type === "image" || item.type === "signature") {
            const div = document.createElement("div");
            div.id = item.id;
            div.className = `editor-placed-img ${editorSelectedId === item.id ? "selected" : ""}`;
            div.style.left = `${item.x}px`;
            div.style.top = `${item.y}px`;
            div.style.width = `${item.width}px`;
            div.style.height = `${item.height}px`;
            div.innerHTML = `<img src="${item.image_data}" alt="Placed Stamp" draggable="false">`;

            div.onpointerdown = (e) => {
                e.preventDefault();
                e.stopPropagation();
                editorSelectedId = item.id;
                const startX = e.clientX;
                const startY = e.clientY;
                const origL = item.x;
                const origT = item.y;
                let moved = false;

                const onMove = (ev) => {
                    const dx = (ev.clientX - startX) / editorZoom;
                    const dy = (ev.clientY - startY) / editorZoom;
                    if (!moved && Math.hypot(dx, dy) > 2) {
                        pushEditorUndoSnapshot(item.page_index);
                        moved = true;
                    }
                    if (!moved) return;
                    item.x = Math.max(0, origL + dx);
                    item.y = Math.max(0, origT + dy);
                    div.style.left = `${item.x}px`;
                    div.style.top = `${item.y}px`;
                };
                const onUp = () => {
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onUp);
                };
                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", onUp);
            };
            container.appendChild(div);
        }
    });
}

function redrawCanvasEdits() {
    const canvas = document.getElementById("editor-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const pageEdits = editorEdits.filter((e) => e.page_index === editorCurrentPageIndex);
    pageEdits.forEach((item) => {
        if (item.type === "whiteout") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(item.x, item.y, item.width, item.height);
        } else if (item.type === "replace_text") {
            if (item.whiteout) {
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(item.whiteout.x, item.whiteout.y, item.whiteout.width, item.whiteout.height);
            }
            if (item.text) {
                const fontStyle = `${item.italic ? "italic " : ""}${item.bold ? "bold " : ""}${item.fontsize || 14}px ${getCssFontFamilyForPdf(item.font)}`;
                ctx.font = fontStyle;
                ctx.fillStyle = item.color || "#000000";
                ctx.textBaseline = "alphabetic";
                ctx.fillText(item.text, item.baseline_x, item.baseline_y);
            }
        } else if (item.type === "redact") {
            ctx.fillStyle = "#000000";
            ctx.fillRect(item.x, item.y, item.width, item.height);
        } else if (item.type === "highlight") {
            ctx.fillStyle = "rgba(255, 235, 59, 0.42)";
            ctx.fillRect(item.x, item.y, item.width, item.height);
        } else if (item.type === "rect") {
            ctx.strokeStyle = item.stroke_color || item.color || "#e5322d";
            ctx.lineWidth = item.stroke_width || 2;
            ctx.strokeRect(item.x, item.y, item.width, item.height);
        } else if (item.type === "line") {
            ctx.strokeStyle = item.color || "#e5322d";
            ctx.lineWidth = item.width || 2;
            ctx.beginPath();
            ctx.moveTo(item.x1, item.y1);
            ctx.lineTo(item.x2, item.y2);
            ctx.stroke();
        } else if (item.type === "drawing" && item.points && item.points.length > 1) {
            ctx.strokeStyle = item.color || "#e5322d";
            ctx.lineWidth = item.width || 2;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.beginPath();
            ctx.moveTo(item.points[0][0], item.points[0][1]);
            for (let i = 1; i < item.points.length; i++) {
                ctx.lineTo(item.points[i][0], item.points[i][1]);
            }
            ctx.stroke();
        }
    });
}

async function changeEditorPage(delta) {
    const newIdx = editorCurrentPageIndex + delta;
    if (newIdx >= 0 && newIdx < editorTotalPages) {
        await loadEditorPage(newIdx);
    }
}

function zoomEditor(delta) {
    editorZoom = Math.max(0.4, Math.min(2.0, editorZoom + delta));
    document.getElementById("editor-page-wrapper").style.transform = `scale(${editorZoom})`;
    document.getElementById("editor-zoom-level").textContent = `${Math.round(editorZoom * 100)}%`;
}

function resetEditorZoom() {
    editorZoom = 1.0;
    document.getElementById("editor-page-wrapper").style.transform = "scale(1)";
    document.getElementById("editor-zoom-level").textContent = "100%";
}

function deleteSelectedEditorItem() {
    if (!editorSelectedId) {
        showToast("Click an item first to select it.", true);
        return;
    }
    const idx = editorEdits.findIndex((e) => e.id === editorSelectedId);
    if (idx !== -1) {
        pushEditorUndoSnapshot(editorEdits[idx].page_index);
        editorEdits.splice(idx, 1);
        editorSelectedId = null;
        redrawCanvasEdits();
        renderDomEdits();
        showToast("Deleted selected item");
    }
}

function handleEditorImageUpload(file) {
    if (!file || !file.type.startsWith("image/")) {
        showToast("Please select a valid image file.", true);
        return;
    }
    readFileAsDataURL(file).then((dataUrl) => {
        const canvas = document.getElementById("editor-canvas");
        pushEditorUndoSnapshot(editorCurrentPageIndex);
        const editId = `img_${Date.now()}`;
        editorEdits.push({
            id: editId,
            page_index: editorCurrentPageIndex,
            type: "image",
            image_data: dataUrl,
            x: 80,
            y: 80,
            width: 140,
            height: 100,
            canvas_width: canvas.width,
            canvas_height: canvas.height
        });
        editorSelectedId = editId;
        renderDomEdits();
        showToast("Image placed on page! Drag to reposition.");
    });
}

function initSignaturePad() {
    sigPadCanvas = document.getElementById("sig-pad-canvas");
    if (!sigPadCanvas) return;
    sigPadCtx = sigPadCanvas.getContext("2d");
    let drawing = false;

    function pos(e) {
        const rect = sigPadCanvas.getBoundingClientRect();
        return {
            x: (e.clientX - rect.left) * (sigPadCanvas.width / Math.max(1, rect.width)),
            y: (e.clientY - rect.top) * (sigPadCanvas.height / Math.max(1, rect.height))
        };
    }

    sigPadCanvas.onpointerdown = (e) => {
        e.preventDefault();
        drawing = true;
        sigPadCanvas.setPointerCapture(e.pointerId);
        const p = pos(e);
        sigPadCtx.beginPath();
        sigPadCtx.moveTo(p.x, p.y);
        sigPadCtx.strokeStyle = "#000000";
        sigPadCtx.lineWidth = 2.5;
        sigPadCtx.lineCap = "round";
    };
    sigPadCanvas.onpointermove = (e) => {
        if (!drawing) return;
        e.preventDefault();
        const p = pos(e);
        sigPadCtx.lineTo(p.x, p.y);
        sigPadCtx.stroke();
    };
    sigPadCanvas.onpointerup = () => { drawing = false; };
    sigPadCanvas.onpointercancel = () => { drawing = false; };
}

function openSignatureModal() {
    document.getElementById("signature-modal").style.display = "flex";
    clearSignaturePad();
}

function closeSignatureModal() {
    document.getElementById("signature-modal").style.display = "none";
}

function clearSignaturePad() {
    if (sigPadCtx && sigPadCanvas) {
        sigPadCtx.clearRect(0, 0, sigPadCanvas.width, sigPadCanvas.height);
    }
}

function applySignatureToPage() {
    if (!sigPadCanvas) return;
    const dataUrl = sigPadCanvas.toDataURL("image/png");
    const canvas = document.getElementById("editor-canvas");
    pushEditorUndoSnapshot(editorCurrentPageIndex);
    const editId = `sig_${Date.now()}`;
    editorEdits.push({
        id: editId,
        page_index: editorCurrentPageIndex,
        type: "signature",
        image_data: dataUrl,
        x: 120,
        y: 200,
        width: 160,
        height: 60,
        canvas_width: canvas.width,
        canvas_height: canvas.height
    });
    closeSignatureModal();
    editorSelectedId = editId;
    renderDomEdits();
    showToast("Signature stamped! Drag to position.");
}

function resetEditor() {
    closeInlineTextEditor();
    if (editorTextLayerTask && typeof editorTextLayerTask.cancel === "function") {
        try {
            editorTextLayerTask.cancel();
        } catch (_) {}
        editorTextLayerTask = null;
    }
    const textLayerEl = document.getElementById("editor-text-layer");
    if (textLayerEl) textLayerEl.innerHTML = "";
    const hitboxesEl = document.getElementById("editor-hitboxes-layer");
    if (hitboxesEl) hitboxesEl.innerHTML = "";
    if (editPdfJsDoc) {
        editPdfJsDoc.destroy();
        editPdfJsDoc = null;
    }
    editCurrentFile = null;
    editorEdits = [];
    editorUndoStacks = {};
    editorRedoStacks = {};
    editorTextHitboxes = [];
    editorSelectedId = null;
    editOutputBlob = null;
    updateUndoRedoButtons();
    document.getElementById("edit-workspace").style.display = "none";
    document.getElementById("edit-dropzone").style.display = "block";
    document.getElementById("edit-result").style.display = "none";
}

async function saveEditorEdits() {
    if (!editCurrentFile) return;

    document.querySelectorAll(".editor-textbox").forEach((el) => {
        const item = editorEdits.find((e) => e.id === el.id);
        if (item) {
            item.text = el.textContent;
            item.width = el.offsetWidth;
            item.height = el.offsetHeight;
        }
    });

    const btn = document.getElementById("btn-save-editor");
    setButtonLoading(btn, true, "Baking Edits...", "Save Edited PDF \u2192");

    try {
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const pdfDoc = await PDFDocument.load(editCurrentFile.bytes, { ignoreEncryption: true });

        const fonts = {
            helv: await pdfDoc.embedFont(StandardFonts.Helvetica),
            helvB: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
            helvI: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
            helvBI: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
            times: await pdfDoc.embedFont(StandardFonts.TimesRoman),
            timesB: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
            timesI: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
            timesBI: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
            courier: await pdfDoc.embedFont(StandardFonts.Courier),
            courierB: await pdfDoc.embedFont(StandardFonts.CourierBold),
            courierI: await pdfDoc.embedFont(StandardFonts.CourierOblique),
            courierBI: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique)
        };

        for (const edit of editorEdits) {
            const page = pdfDoc.getPage(edit.page_index);
            const { width: pageW, height: pageH } = page.getSize();
            const sx = pageW / Math.max(1, edit.canvas_width || pageW);
            const sy = pageH / Math.max(1, edit.canvas_height || pageH);

            if (edit.type === "whiteout" || edit.type === "redact") {
                const fill = edit.type === "whiteout" ? rgb(1, 1, 1) : rgb(0, 0, 0);
                page.drawRectangle({
                    x: edit.x * sx,
                    y: pageH - (edit.y + edit.height) * sy,
                    width: edit.width * sx,
                    height: edit.height * sy,
                    color: fill
                });
            } else if (edit.type === "replace_text") {
                if (edit.whiteout) {
                    page.drawRectangle({
                        x: edit.whiteout.x * sx,
                        y: pageH - (edit.whiteout.y + edit.whiteout.height) * sy,
                        width: edit.whiteout.width * sx,
                        height: edit.whiteout.height * sy,
                        color: rgb(1, 1, 1)
                    });
                }
                if (edit.text) {
                    const col = hexToRgb01(edit.color || "#000000");
                    const suffix = (edit.bold ? "B" : "") + (edit.italic ? "I" : "");
                    const fKey = `${edit.font || "helv"}${suffix}`;
                    const fontObj = fonts[fKey] || fonts.helv;
                    const fontSize = (edit.fontsize || 14) * sy;
                    page.drawText(String(edit.text), {
                        x: edit.baseline_x * sx,
                        y: pageH - edit.baseline_y * sy,
                        size: fontSize,
                        font: fontObj,
                        color: rgb(col.r, col.g, col.b)
                    });
                }
            } else if (edit.type === "highlight") {
                page.drawRectangle({
                    x: edit.x * sx,
                    y: pageH - (edit.y + edit.height) * sy,
                    width: edit.width * sx,
                    height: edit.height * sy,
                    color: rgb(1, 0.92, 0.23),
                    opacity: 0.42
                });
            } else if (edit.type === "rect") {
                const col = hexToRgb01(edit.stroke_color || edit.color || "#000000");
                page.drawRectangle({
                    x: edit.x * sx,
                    y: pageH - (edit.y + edit.height) * sy,
                    width: edit.width * sx,
                    height: edit.height * sy,
                    borderColor: rgb(col.r, col.g, col.b),
                    borderWidth: (edit.stroke_width || 2) * sx
                });
            } else if (edit.type === "line") {
                const col = hexToRgb01(edit.color || "#000000");
                page.drawLine({
                    start: { x: edit.x1 * sx, y: pageH - edit.y1 * sy },
                    end: { x: edit.x2 * sx, y: pageH - edit.y2 * sy },
                    thickness: (edit.width || 2) * sx,
                    color: rgb(col.r, col.g, col.b)
                });
            } else if (edit.type === "drawing" && edit.points && edit.points.length > 1) {
                const col = hexToRgb01(edit.color || "#000000");
                for (let i = 1; i < edit.points.length; i++) {
                    page.drawLine({
                        start: { x: edit.points[i - 1][0] * sx, y: pageH - edit.points[i - 1][1] * sy },
                        end: { x: edit.points[i][0] * sx, y: pageH - edit.points[i][1] * sy },
                        thickness: (edit.width || 2) * sx,
                        color: rgb(col.r, col.g, col.b)
                    });
                }
            } else if (edit.type === "text" && edit.text) {
                const col = hexToRgb01(edit.color || "#000000");
                const suffix = (edit.bold ? "B" : "") + (edit.italic ? "I" : "");
                const fKey = `${edit.font || "helv"}${suffix}`;
                const fontObj = fonts[fKey] || fonts.helv;
                const fontSize = (edit.fontsize || 14) * sy;
                const lines = String(edit.text).split("\n");
                lines.forEach((ln, idx) => {
                    page.drawText(ln, {
                        x: (edit.x + 4) * sx,
                        y: pageH - (edit.y + 4) * sy - fontSize * (idx + 1),
                        size: fontSize,
                        font: fontObj,
                        color: rgb(col.r, col.g, col.b)
                    });
                });
            } else if ((edit.type === "image" || edit.type === "signature") && edit.image_data) {
                let embedded;
                if (edit.image_data.startsWith("data:image/jpeg") || edit.image_data.startsWith("data:image/jpg")) {
                    embedded = await pdfDoc.embedJpg(dataUrlToUint8Array(edit.image_data));
                } else {
                    const img = await loadImageFromUrl(edit.image_data);
                    const c = document.createElement("canvas");
                    c.width = img.naturalWidth || img.width;
                    c.height = img.naturalHeight || img.height;
                    c.getContext("2d").drawImage(img, 0, 0);
                    const pngBlob = await canvasToBlob(c, "image/png");
                    embedded = await pdfDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
                }
                page.drawImage(embedded, {
                    x: edit.x * sx,
                    y: pageH - (edit.y + edit.height) * sy,
                    width: edit.width * sx,
                    height: edit.height * sy
                });
            }
        }

        const outBytes = await pdfDoc.save();
        editOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        editOutputName = `${stripExtension(editCurrentFile.name)}_edited.pdf`;

        const resEl = document.getElementById("edit-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDF Edited Successfully!</h3>
            <p>Applied all edits into <strong>${escapeHtmlStr(editOutputName)}</strong> (${formatBytes(editOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(editOutputBlob, editOutputName)">Download Edited PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetEditor()">Edit Another Document</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Edited PDF ready to download!");
    } catch (err) {
        showToast("Error saving: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Baking Edits...", "Save Edited PDF \u2192");
    }
}
