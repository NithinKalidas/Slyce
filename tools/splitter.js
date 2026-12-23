// Slyce Tool: Split PDF (Client-Side via pdf-lib + PDF.js + JSZip)

let splitCurrentFile = null;
let splitPageThumbnails = [];
let splitSelectedPages = new Set();
let splitMode = "all";
let splitOutputBlob = null;
let splitOutputName = "split_pages.zip";

async function handleSplitFile(file) {
    if (!file) return;
    try {
        showToast("Analyzing PDF pages...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        splitCurrentFile = info;
        splitSelectedPages.clear();
        document.getElementById("split-extract-input").value = "";
        document.getElementById("split-dropzone").style.display = "none";
        document.getElementById("split-workspace").style.display = "block";
        document.getElementById("split-result").style.display = "none";
        document.getElementById("split-filename").textContent = info.name;
        document.getElementById("split-total-pages").textContent = `${info.pageCount} pages`;
        document.getElementById("split-filesize").textContent = info.size_formatted;

        splitPageThumbnails = await renderPdfThumbnails(info.bytes, 0.28);
        renderSplitThumbnails();
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function renderSplitThumbnails() {
    const grid = document.getElementById("split-thumbnails-grid");
    document.getElementById("split-loaded-thumbs").textContent = `${splitPageThumbnails.length} pages`;
    grid.innerHTML = "";
    splitPageThumbnails.forEach((p) => {
        const box = document.createElement("div");
        box.className = `page-thumb-box ${splitSelectedPages.has(p.page_number) ? "selected" : ""}`;
        box.onclick = () => togglePageSelection(p.page_number);
        box.innerHTML = `<img class="page-thumb-img" src="${p.thumbnail}" alt="Page ${p.page_number}"><span class="page-thumb-num">Page ${p.page_number}</span>`;
        grid.appendChild(box);
    });
}

function togglePageSelection(pageNum) {
    if (splitSelectedPages.has(pageNum)) splitSelectedPages.delete(pageNum);
    else splitSelectedPages.add(pageNum);
    renderSplitThumbnails();
    const sorted = Array.from(splitSelectedPages).sort((a, b) => a - b);
    document.getElementById("split-extract-input").value = sorted.join(", ");
    if (splitMode !== "extract") setSplitMode("extract");
}

function syncExtractInputToThumbnails() {
    const val = document.getElementById("split-extract-input").value;
    splitSelectedPages.clear();
    val.split(",").map((p) => p.trim()).filter(Boolean).forEach((part) => {
        if (part.includes("-")) {
            const [start, end] = part.split("-").map((n) => parseInt(n, 10));
            if (!Number.isNaN(start) && !Number.isNaN(end)) {
                const lo = Math.max(1, Math.min(start, end));
                const hi = Math.max(start, end);
                for (let i = lo; i <= hi; i++) splitSelectedPages.add(i);
            }
        } else {
            const p = parseInt(part, 10);
            if (!Number.isNaN(p) && p >= 1) splitSelectedPages.add(p);
        }
    });
    renderSplitThumbnails();
}

function setSplitMode(mode) {
    splitMode = mode;
    document.querySelectorAll(".mode-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.mode === mode);
    });
    ["all", "ranges", "extract", "fixed"].forEach((m) => {
        const panel = document.getElementById(`split-panel-${m}`);
        if (panel) panel.style.display = m === mode ? "block" : "none";
    });
}

function resetSplit() {
    splitCurrentFile = null;
    splitPageThumbnails = [];
    splitSelectedPages.clear();
    splitOutputBlob = null;
    document.getElementById("split-workspace").style.display = "none";
    document.getElementById("split-dropzone").style.display = "block";
    document.getElementById("split-result").style.display = "none";
}

async function buildSingleSplitPdf(PDFDocument, srcDoc, zeroBasedIndices) {
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(srcDoc, zeroBasedIndices);
    copied.forEach((p) => outDoc.addPage(p));
    return await outDoc.save();
}

async function executeSplit() {
    if (!splitCurrentFile) {
        showToast("Please select a PDF first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-split");
    setButtonLoading(btn, true, "Splitting...", "Split Document \u2192");

    try {
        const { PDFDocument } = window.PDFLib;
        const srcDoc = await PDFDocument.load(splitCurrentFile.bytes, { ignoreEncryption: true });
        const totalPages = srcDoc.getPageCount();
        const baseName = stripExtension(splitCurrentFile.name);
        const outputs = []; // [{ name, bytes }]

        if (splitMode === "all") {
            for (let i = 0; i < totalPages; i++) {
                const bytes = await buildSingleSplitPdf(PDFDocument, srcDoc, [i]);
                outputs.push({ name: `${baseName}_page_${i + 1}.pdf`, bytes });
            }
        } else if (splitMode === "ranges") {
            const rawRanges = document.getElementById("split-ranges-input").value.trim();
            if (!rawRanges) {
                throw new Error("Please enter at least one page range (e.g. 1-3, 4-6).");
            }
            const parts = rawRanges.split(",").map((s) => s.trim()).filter(Boolean);
            for (let idx = 0; idx < parts.length; idx++) {
                const indices = parsePageRange(parts[idx], totalPages);
                const bytes = await buildSingleSplitPdf(PDFDocument, srcDoc, indices);
                const safeLabel = parts[idx].replace(/\s+/g, "").replace(/[^0-9-]/g, "") || `part${idx + 1}`;
                outputs.push({ name: `${baseName}_pages_${safeLabel}.pdf`, bytes });
            }
        } else if (splitMode === "extract") {
            const rawExtract = document.getElementById("split-extract-input").value.trim();
            const mergeExtracted = document.getElementById("split-merge-extracted").checked;
            if (!rawExtract) {
                throw new Error("Select pages or enter page numbers to extract.");
            }
            const indices = parsePageRange(rawExtract, totalPages);
            if (mergeExtracted) {
                const bytes = await buildSingleSplitPdf(PDFDocument, srcDoc, indices);
                outputs.push({ name: `${baseName}_extracted.pdf`, bytes });
            } else {
                for (const i of indices) {
                    const bytes = await buildSingleSplitPdf(PDFDocument, srcDoc, [i]);
                    outputs.push({ name: `${baseName}_page_${i + 1}.pdf`, bytes });
                }
            }
        } else if (splitMode === "fixed") {
            const interval = Math.max(1, parseInt(document.getElementById("split-fixed-interval").value, 10) || 1);
            let partNum = 1;
            for (let start = 0; start < totalPages; start += interval) {
                const indices = [];
                for (let j = start; j < Math.min(totalPages, start + interval); j++) {
                    indices.push(j);
                }
                const bytes = await buildSingleSplitPdf(PDFDocument, srcDoc, indices);
                outputs.push({
                    name: `${baseName}_part_${partNum}_p${indices[0] + 1}-${indices[indices.length - 1] + 1}.pdf`,
                    bytes
                });
                partNum++;
            }
        }

        if (outputs.length === 0) {
            throw new Error("No pages matched your split options.");
        }

        let isZip = false;
        if (outputs.length === 1) {
            splitOutputBlob = new Blob([outputs[0].bytes], { type: "application/pdf" });
            splitOutputName = outputs[0].name;
        } else {
            isZip = true;
            const zip = new window.JSZip();
            outputs.forEach((item) => zip.file(item.name, item.bytes));
            splitOutputBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
            splitOutputName = `${baseName}_split.zip`;
        }

        const resEl = document.getElementById("split-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDF Split Successfully!</h3>
            <p>Created <strong>${outputs.length}</strong> file(s) - ${formatBytes(splitOutputBlob.size)} (${escapeHtmlStr(splitOutputName)})</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(splitOutputBlob, splitOutputName)">Download ${isZip ? "ZIP Archive" : "PDF"}</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetSplit()">Split Another PDF</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("PDF split successfully!");
    } catch (err) {
        showToast("Error splitting: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Splitting...", "Split Document \u2192");
    }
}
