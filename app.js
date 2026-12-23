// Slyce - Client-Side PWA Core Application & Shared Helpers

// Configure Mozilla PDF.js worker locally for 100% offline use
if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.js";
}

// Theme & Palette state
let currentTheme = localStorage.getItem("slyce_theme") || "light";
let currentPalette = localStorage.getItem("slyce_palette") || "indigo";

// Navigation state
let currentCategoryFilter = "all";
let currentActiveTab = "home";
let navHistoryStack = ["home"];
let navHistoryIndex = 0;

// Track object URLs created for result downloads so we can release memory safely
const activeObjectUrls = new Set();

document.addEventListener("DOMContentLoaded", () => {
    applyTheme(currentTheme);
    setThemePalette(currentPalette, false);
    setupDropzones();
    initNavigationHistory();
    registerServiceWorker();
});

// ==========================================
// PWA SERVICE WORKER REGISTRATION
// ==========================================
function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.protocol !== "http:") return;
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./service-worker.js").catch((err) => {
            console.warn("Service worker registration skipped:", err.message);
        });
    });
}

// ==========================================
// THEME & PALETTE
// ==========================================
function toggleTheme() {
    currentTheme = currentTheme === "light" ? "dark" : "light";
    localStorage.setItem("slyce_theme", currentTheme);
    applyTheme(currentTheme);
}

function applyTheme(theme) {
    if (theme === "dark") {
        document.body.classList.add("theme-dark");
        document.body.classList.remove("theme-light");
    } else {
        document.body.classList.add("theme-light");
        document.body.classList.remove("theme-dark");
    }
}

function setThemePalette(paletteName, save = true) {
    currentPalette = paletteName;
    document.body.setAttribute("data-palette", paletteName);
    if (save) {
        localStorage.setItem("slyce_palette", paletteName);
    }
    document.querySelectorAll(".palette-dot").forEach((dot) => {
        dot.classList.toggle("active", dot.classList.contains(`dot-${paletteName}`));
    });
}

// ==========================================
// NAVIGATION & HISTORY
// ==========================================
function getTabFromHash() {
    const hash = (window.location.hash || "").replace(/^#/, "").trim();
    if (!hash) return "home";
    const section = document.getElementById(`view-${hash}`);
    return section ? hash : "home";
}

function initNavigationHistory() {
    const initialTab = getTabFromHash();
    navHistoryStack = [initialTab];
    navHistoryIndex = 0;
    const url = initialTab === "home"
        ? (window.location.pathname + window.location.search)
        : `#${initialTab}`;
    if (window.history && window.history.replaceState) {
        window.history.replaceState({ tab: initialTab, navIdx: 0 }, "", url);
    }
    navigateTo(initialTab, { pushHistory: false, skipScroll: true });
}

window.addEventListener("popstate", (event) => {
    let targetTab = "home";
    if (event.state && event.state.tab) {
        targetTab = event.state.tab;
        if (typeof event.state.navIdx === "number" && event.state.navIdx >= 0 && event.state.navIdx < navHistoryStack.length) {
            navHistoryIndex = event.state.navIdx;
        }
    } else {
        targetTab = getTabFromHash();
    }
    navigateTo(targetTab, { pushHistory: false });
});

function updateToolNavBar(tabName) {
    const navBar = document.getElementById("tool-nav-bar");
    const forwardBtn = document.getElementById("btn-tool-forward");
    if (!navBar) return;

    navBar.style.display = tabName === "home" ? "none" : "flex";

    if (forwardBtn) {
        const hasForward = navHistoryIndex < (navHistoryStack.length - 1);
        forwardBtn.disabled = !hasForward;
        forwardBtn.classList.toggle("disabled", !hasForward);
    }
}

function navigateTo(tabName, options = {}) {
    const pushHistory = options.pushHistory !== false;
    const targetSection = document.getElementById(`view-${tabName}`);
    if (!targetSection) {
        tabName = "home";
    }

    if (pushHistory && tabName !== currentActiveTab) {
        navHistoryStack = navHistoryStack.slice(0, navHistoryIndex + 1);
        navHistoryStack.push(tabName);
        navHistoryIndex = navHistoryStack.length - 1;
        const url = tabName === "home"
            ? (window.location.pathname + window.location.search)
            : `#${tabName}`;
        if (window.history && window.history.pushState) {
            window.history.pushState({ tab: tabName, navIdx: navHistoryIndex }, "", url);
        }
    }

    currentActiveTab = tabName;

    document.querySelectorAll(".view-section").forEach((sec) => sec.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((btn) => btn.classList.remove("active"));

    const activeSection = document.getElementById(`view-${tabName}`);
    if (activeSection) {
        activeSection.classList.add("active");
    }

    if (tabName === "home") {
        const activeNavBtn = document.querySelector(`.nav-btn[data-cat="${currentCategoryFilter}"]`)
            || document.querySelector(`.nav-btn[data-tab="home"]`);
        if (activeNavBtn) activeNavBtn.classList.add("active");
    } else {
        const targetBtn = document.querySelector(`.nav-btn[data-tab="${tabName}"]`);
        if (targetBtn) targetBtn.classList.add("active");
    }

    updateToolNavBar(tabName);

    if (!options.skipScroll) {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
}

function goBackToAllTools() {
    if (navHistoryIndex > 0 && navHistoryStack[navHistoryIndex - 1] === "home") {
        window.history.back();
    } else {
        navigateTo("home");
    }
}

function goForwardInTools() {
    if (navHistoryIndex < navHistoryStack.length - 1) {
        window.history.forward();
    }
}

function filterCategory(cat) {
    currentCategoryFilter = cat;

    const homeSection = document.getElementById("view-home");
    if (!homeSection.classList.contains("active")) {
        navigateTo("home");
    }

    document.querySelectorAll(".category-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.filter === cat);
    });

    document.querySelectorAll(".nav-btn[data-cat]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.cat === cat);
    });

    document.querySelectorAll(".tools-grid .tool-card").forEach((card) => {
        const cardCat = card.dataset.category || "";
        if (cat === "all") {
            card.classList.remove("category-hidden");
        } else {
            const matches = cardCat.split(/\s+/).includes(cat);
            card.classList.toggle("category-hidden", !matches);
        }
    });
}

// ==========================================
// UI HELPERS
// ==========================================
let toastTimer = null;
function showToast(message, isError = false) {
    const toast = document.getElementById("toast");
    const msgEl = document.getElementById("toast-message");
    if (!toast || !msgEl) return;
    msgEl.textContent = message;
    toast.style.borderColor = isError ? "#ef4444" : "var(--border-color)";
    toast.style.color = isError ? "#ef4444" : "var(--text-main)";
    toast.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.style.display = "none";
    }, 3800);
}

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(i >= 2 ? 2 : 1)) + " " + sizes[i];
}

function escapeHtmlStr(str) {
    if (str === null || str === undefined) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function escapeRegexChars(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripExtension(filename) {
    return String(filename || "document").replace(/\.[^/.]+$/, "");
}

function sanitizeFilename(name, fallback = "output") {
    const cleaned = String(name || fallback).replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").trim();
    return cleaned || fallback;
}

function setButtonLoading(btn, isLoading, loadingText, defaultText) {
    if (!btn) return;
    const spinner = btn.querySelector(".spinner");
    const btnText = btn.querySelector(".btn-text");
    btn.disabled = isLoading;
    if (spinner) spinner.style.display = isLoading ? "inline-block" : "none";
    if (btnText) btnText.textContent = isLoading ? loadingText : defaultText;
}

// ==========================================
// DOWNLOAD HELPERS (Android Chrome, iOS Safari & Desktop)
// ==========================================
function createManagedObjectUrl(blob) {
    const url = URL.createObjectURL(blob);
    activeObjectUrls.add(url);
    return url;
}

function revokeManagedObjectUrl(url) {
    if (url && activeObjectUrls.has(url)) {
        URL.revokeObjectURL(url);
        activeObjectUrls.delete(url);
    }
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "download";
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Delay revoke so iOS Safari and Android Chrome reliably complete the download
    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 60000);
}

// Helper to bind a click handler on a download button inside result cards
function makeDownloadButtonHtml(label, idAttr, extraAttrs = "") {
    return `<button type="button" id="${idAttr}" class="btn btn-primary btn-lg" ${extraAttrs}>${escapeHtmlStr(label)}</button>`;
}

// ==========================================
// FILE & IMAGE HELPERS
// ==========================================
function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("Failed to read file."));
        reader.readAsArrayBuffer(file);
    });
}

function readFileAsUint8Array(file) {
    return readFileAsArrayBuffer(file).then((buf) => new Uint8Array(buf));
}

function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("Failed to read file."));
        reader.readAsDataURL(file);
    });
}

function loadImageFromUrl(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Failed to load image."));
        img.src = src;
    });
}

async function loadImageFromFile(file) {
    const url = URL.createObjectURL(file);
    try {
        return await loadImageFromUrl(url);
    } finally {
        URL.revokeObjectURL(url);
    }
}

function canvasToBlob(canvas, mimeType = "image/jpeg", quality = 0.85) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (blob) resolve(blob);
                else reject(new Error("Canvas export failed."));
            },
            mimeType,
            quality
        );
    });
}

function dataUrlToUint8Array(dataUrl) {
    const parts = dataUrl.split(",");
    const base64 = parts[1] || "";
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function hexToRgb01(hexStr) {
    const h = String(hexStr || "#000000").replace("#", "").trim();
    if (h.length !== 6) return { r: 0.3, g: 0.3, b: 0.3 };
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
        return { r: 0.3, g: 0.3, b: 0.3 };
    }
    return { r, g, b };
}

// ==========================================
// PDF.js & SHARED PDF HELPERS
// ==========================================
function isPdfFile(file) {
    return Boolean(file && (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")));
}

function parsePageRange(rangeStr, maxPages) {
    if (!rangeStr || ["all", "*"].includes(rangeStr.trim().toLowerCase())) {
        return Array.from({ length: maxPages }, (_, i) => i);
    }
    const pages = new Set();
    rangeStr.split(",").map((p) => p.trim()).filter(Boolean).forEach((part) => {
        if (part.includes("-")) {
            const sub = part.split("-").map((s) => s.trim());
            if (sub.length === 2) {
                let start = parseInt(sub[0], 10);
                let end = parseInt(sub[1], 10);
                if (!Number.isNaN(start) && !Number.isNaN(end)) {
                    start = Math.max(1, Math.min(start, maxPages));
                    end = Math.max(1, Math.min(end, maxPages));
                    if (start <= end) {
                        for (let p = start; p <= end; p++) pages.add(p - 1);
                    } else {
                        for (let p = start; p >= end; p--) pages.add(p - 1);
                    }
                }
            }
        } else {
            const p = parseInt(part, 10);
            if (!Number.isNaN(p) && p >= 1 && p <= maxPages) {
                pages.add(p - 1);
            }
        }
    });
    const sorted = Array.from(pages).sort((a, b) => a - b);
    return sorted.length ? sorted : Array.from({ length: maxPages }, (_, i) => i);
}

// Always clones the Uint8Array before passing to PDF.js so worker transfer never detaches our stored buffer
async function openPdfJsDocument(uint8Bytes, password = "") {
    if (!window.pdfjsLib) {
        throw new Error("PDF.js library failed to load.");
    }
    const params = { data: uint8Bytes.slice(0) };
    if (password) params.password = password;
    return await window.pdfjsLib.getDocument(params).promise;
}

async function renderPdfPageToCanvas(pdfJsDoc, pageNumber1Based, scale = 1.0, grayscale = false) {
    const page = await pdfJsDoc.getPage(pageNumber1Based);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    if (grayscale) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
            const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = lum;
            d[i + 1] = lum;
            d[i + 2] = lum;
        }
        ctx.putImageData(imgData, 0, 0);
    }

    return { canvas, width: canvas.width, height: canvas.height, page };
}

async function renderPdfPageToDataUrl(pdfJsDoc, pageNumber1Based, opts = {}) {
    const scale = opts.scale || 1.5;
    const format = opts.format || "image/jpeg";
    const quality = opts.quality !== undefined ? opts.quality : 0.88;
    const { canvas, width, height, page } = await renderPdfPageToCanvas(pdfJsDoc, pageNumber1Based, scale, Boolean(opts.grayscale));
    const baseViewport = page.getViewport({ scale: 1.0 });
    return {
        dataUrl: canvas.toDataURL(format, quality),
        pixelWidth: width,
        pixelHeight: height,
        pointWidth: baseViewport.width,
        pointHeight: baseViewport.height
    };
}

async function inspectLocalPdf(file, options = {}) {
    if (!isPdfFile(file)) {
        throw new Error("Please select a valid PDF file.");
    }
    const bytes = await readFileAsUint8Array(file);
    let pageCount = 0;
    let needsPassword = false;
    let thumbnail = "";

    try {
        const pdfDoc = await openPdfJsDocument(bytes);
        pageCount = pdfDoc.numPages;
        if (options.withThumbnail !== false && pageCount > 0) {
            const rendered = await renderPdfPageToDataUrl(pdfDoc, 1, { scale: 0.4, format: "image/jpeg", quality: 0.72 });
            thumbnail = rendered.dataUrl;
        }
        await pdfDoc.destroy();
    } catch (err) {
        if (err && (err.name === "PasswordException" || String(err.message || "").toLowerCase().includes("password"))) {
            needsPassword = true;
        } else {
            throw err;
        }
    }

    return {
        file,
        name: file.name,
        size: file.size,
        size_formatted: formatBytes(file.size),
        bytes,
        pageCount,
        thumbnail,
        needsPassword
    };
}

async function renderPdfThumbnails(uint8Bytes, scale = 0.32) {
    const pdfDoc = await openPdfJsDocument(uint8Bytes);
    const pages = [];
    try {
        for (let p = 1; p <= pdfDoc.numPages; p++) {
            const rendered = await renderPdfPageToDataUrl(pdfDoc, p, {
                scale,
                format: "image/jpeg",
                quality: 0.72
            });
            pages.push({
                page_number: p,
                thumbnail: rendered.dataUrl
            });
        }
    } finally {
        await pdfDoc.destroy();
    }
    return pages;
}

// ==========================================
// UNIVERSAL DRAG & DROP SETUP
// ==========================================
function setupDropzones() {
    const dropzones = [
        { id: "edit-dropzone", handler: (files) => window.handleEditPdfFile && handleEditPdfFile(files[0]) },
        { id: "merge-dropzone", handler: (files) => window.handleMergeFiles && handleMergeFiles(files) },
        { id: "split-dropzone", handler: (files) => window.handleSplitFile && handleSplitFile(files[0]) },
        { id: "compress-dropzone", handler: (files) => window.handleCompressFile && handleCompressFile(files[0]) },
        { id: "pdf-to-img-dropzone", handler: (files) => window.handlePdfToImgFile && handlePdfToImgFile(files[0]) },
        { id: "img-to-pdf-dropzone", handler: (files) => window.handleImgToPdfFiles && handleImgToPdfFiles(files) },
        { id: "protect-dropzone", handler: (files) => window.handleProtectFile && handleProtectFile(files[0]) },
        { id: "unlock-dropzone", handler: (files) => window.handleUnlockFile && handleUnlockFile(files[0]) },
        { id: "organize-dropzone", handler: (files) => window.handleOrganizeFile && handleOrganizeFile(files[0]) },
        { id: "watermark-dropzone", handler: (files) => window.handleWatermarkFile && handleWatermarkFile(files[0]) },
        { id: "numbers-dropzone", handler: (files) => window.handleNumbersFile && handleNumbersFile(files[0]) },
        { id: "img-conv-dropzone", handler: (files) => window.handleImageConverterFiles && handleImageConverterFiles(files) },
        { id: "pdf-to-word-dropzone", handler: (files) => window.handlePdfToWordFile && handlePdfToWordFile(files[0]) },
        { id: "rotate-dropzone", handler: (files) => window.handleRotateFile && handleRotateFile(files[0]) },
        { id: "sign-dropzone", handler: (files) => window.handleSignFile && handleSignFile(files[0]) },
        { id: "compare-dropzone-a", handler: (files) => window.handleCompareFileA && handleCompareFileA(files[0]) },
        { id: "compare-dropzone-b", handler: (files) => window.handleCompareFileB && handleCompareFileB(files[0]) },
        { id: "compress-img-dropzone", handler: (files) => window.handleCompressImageFile && handleCompressImageFile(files[0]) },
        { id: "remove-bg-dropzone", handler: (files) => window.handleRemoveBgFile && handleRemoveBgFile(files[0]) },
        { id: "zip-search-dropzone", handler: (files) => window.handleZipSearchFile && handleZipSearchFile(files[0]) },
        { id: "zip-replace-dropzone", handler: (files) => window.handleZipReplaceFile && handleZipReplaceFile(files[0]) }
    ];

    dropzones.forEach(({ id, handler }) => {
        const el = document.getElementById(id);
        if (!el) return;

        ["dragenter", "dragover"].forEach((eventName) => {
            el.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                el.classList.add("dragover");
            }, false);
        });

        ["dragleave", "drop"].forEach((eventName) => {
            el.addEventListener(eventName, (e) => {
                e.preventDefault();
                e.stopPropagation();
                el.classList.remove("dragover");
            }, false);
        });

        el.addEventListener("drop", (e) => {
            const files = e.dataTransfer && e.dataTransfer.files;
            if (files && files.length > 0) {
                handler(files);
            }
        }, false);
    });
}
