// Slyce Tool: Merge PDF & Organize Pages (Client-Side via pdf-lib + PDF.js)

// ==========================================
// 1. MERGE PDF
// ==========================================
let mergeList = [];
let mergeOutputBlob = null;
let mergeOutputName = "merged_document.pdf";

async function handleMergeFiles(files) {
    if (!files || files.length === 0) return;
    const pdfFiles = Array.from(files).filter((f) => isPdfFile(f));
    if (pdfFiles.length === 0) {
        showToast("Please select valid PDF files.", true);
        return;
    }

    showToast(`Loading ${pdfFiles.length} PDF(s)...`);
    let added = 0;

    for (const file of pdfFiles) {
        try {
            const info = await inspectLocalPdf(file, { withThumbnail: true });
            if (info.needsPassword) {
                showToast(`Skipped "${file.name}" (password-protected).`, true);
                continue;
            }
            mergeList.push({
                id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                name: info.name,
                pages: info.pageCount,
                size_formatted: info.size_formatted,
                bytes: info.bytes,
                thumbnail: info.thumbnail,
                range: "",
                rotation: 0
            });
            added++;
        } catch (err) {
            showToast(`Could not read "${file.name}": ${err.message}`, true);
        }
    }

    if (added > 0) {
        renderMergeCards();
        showToast(`Added ${added} PDF(s) to merge list.`);
    }
}

function renderMergeCards() {
    const workspace = document.getElementById("merge-workspace");
    const dropzone = document.getElementById("merge-dropzone");
    const cardsList = document.getElementById("merge-cards-list");
    const countBadge = document.getElementById("merge-file-count");
    const pageBadge = document.getElementById("merge-page-count");

    if (mergeList.length === 0) {
        workspace.style.display = "none";
        dropzone.style.display = "block";
        return;
    }

    dropzone.style.display = "none";
    workspace.style.display = "block";

    countBadge.textContent = `${mergeList.length} file${mergeList.length > 1 ? "s" : ""}`;
    const totalPages = mergeList.reduce((acc, cur) => acc + (cur.pages || 0), 0);
    pageBadge.textContent = `${totalPages} pages total`;
    cardsList.innerHTML = "";

    mergeList.forEach((item, index) => {
        const card = document.createElement("div");
        card.className = "pdf-card";
        card.innerHTML = `
            <div class="pdf-card-thumb">
                ${item.thumbnail
                    ? `<img src="${item.thumbnail}" alt="Page 1" style="transform: rotate(${item.rotation}deg);">`
                    : `<span style="color:var(--text-muted); font-size:12px;">PDF</span>`
                }
            </div>
            <div class="pdf-card-body">
                <div class="pdf-card-title" title="${escapeHtmlStr(item.name)}">${index + 1}. ${escapeHtmlStr(item.name)}</div>
                <div class="pdf-card-meta">
                    <span>${item.pages} page${item.pages > 1 ? "s" : ""}</span>
                    <span>${escapeHtmlStr(item.size_formatted)}</span>
                </div>
                <div class="pdf-card-options">
                    <label>Page range (optional):</label>
                    <input type="text" placeholder="e.g. 1-3, 5" value="${escapeHtmlStr(item.range)}" onchange="updateMergeRange(${index}, this.value)">
                </div>
            </div>
            <div class="pdf-card-actions">
                <div>
                    <button type="button" class="card-btn" onclick="moveMergeCard(${index}, -1)" ${index === 0 ? "disabled" : ""} title="Move left">&larr;</button>
                    <button type="button" class="card-btn" onclick="moveMergeCard(${index}, 1)" ${index === mergeList.length - 1 ? "disabled" : ""} title="Move right">&rarr;</button>
                    <button type="button" class="card-btn" onclick="rotateMergeCard(${index})" title="Rotate 90°">&#8635;</button>
                </div>
                <button type="button" class="card-btn card-btn-danger" onclick="removeMergeCard(${index})" title="Remove">&#10005;</button>
            </div>
        `;
        cardsList.appendChild(card);
    });
}

function updateMergeRange(index, val) {
    if (mergeList[index]) mergeList[index].range = String(val || "").trim();
}

function moveMergeCard(index, delta) {
    const newIdx = index + delta;
    if (newIdx < 0 || newIdx >= mergeList.length) return;
    const item = mergeList.splice(index, 1)[0];
    mergeList.splice(newIdx, 0, item);
    renderMergeCards();
}

function rotateMergeCard(index) {
    if (mergeList[index]) {
        mergeList[index].rotation = (mergeList[index].rotation + 90) % 360;
        renderMergeCards();
    }
}

function removeMergeCard(index) {
    mergeList.splice(index, 1);
    renderMergeCards();
}

function clearMergeFiles() {
    mergeList = [];
    mergeOutputBlob = null;
    renderMergeCards();
    document.getElementById("merge-result").style.display = "none";
}

async function executeMerge() {
    if (mergeList.length < 1) {
        showToast("Add at least 1 PDF to merge.", true);
        return;
    }
    const btn = document.getElementById("btn-do-merge");
    setButtonLoading(btn, true, "Merging...", "Merge Documents \u2192");

    try {
        const { PDFDocument, degrees } = window.PDFLib;
        const mergedPdf = await PDFDocument.create();

        for (const item of mergeList) {
            const srcDoc = await PDFDocument.load(item.bytes, { ignoreEncryption: true });
            const pageIndices = parsePageRange(item.range, srcDoc.getPageCount());
            const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);

            copiedPages.forEach((page) => {
                if (item.rotation) {
                    const currentRot = page.getRotation().angle || 0;
                    page.setRotation(degrees((currentRot + item.rotation) % 360));
                }
                mergedPdf.addPage(page);
            });
        }

        const mergedBytes = await mergedPdf.save();
        mergeOutputBlob = new Blob([mergedBytes], { type: "application/pdf" });

        const rawName = document.getElementById("merge-output-name").value.trim();
        let filename = sanitizeFilename(rawName || "merged_document.pdf", "merged_document.pdf");
        if (!filename.toLowerCase().endsWith(".pdf")) filename += ".pdf";
        mergeOutputName = filename;

        const outPages = mergedPdf.getPageCount();
        const resEl = document.getElementById("merge-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>PDFs Merged Successfully!</h3>
            <p>Combined ${mergeList.length} file(s) into <strong>${escapeHtmlStr(filename)}</strong> (${outPages} pages, ${formatBytes(mergeOutputBlob.size)})</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(mergeOutputBlob, mergeOutputName)">Download Merged PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="clearMergeFiles()">Merge More PDFs</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("PDFs successfully merged!");
    } catch (err) {
        showToast("Error merging: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Merging...", "Merge Documents \u2192");
    }
}

// ==========================================
// 2. ORGANIZE PAGES
// ==========================================
let organizeCurrentFile = null;
let organizePagesList = [];
let organizeOutputBlob = null;
let organizeOutputName = "organized.pdf";

async function handleOrganizeFile(file) {
    if (!file) return;
    try {
        showToast("Loading page thumbnails...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        organizeCurrentFile = info;
        document.getElementById("organize-dropzone").style.display = "none";
        document.getElementById("organize-workspace").style.display = "block";
        document.getElementById("organize-result").style.display = "none";
        document.getElementById("organize-filename").textContent = info.name;

        const thumbs = await renderPdfThumbnails(info.bytes, 0.34);
        organizePagesList = thumbs.map((p, idx) => ({
            original_index: idx,
            display_num: idx + 1,
            thumbnail: p.thumbnail,
            rotation: 0
        }));
        renderOrganizeGrid();
        showToast("Pages loaded. Reorder, rotate, or remove pages.");
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function renderOrganizeGrid() {
    const grid = document.getElementById("organize-cards-grid");
    const countBadge = document.getElementById("organize-page-count");
    countBadge.textContent = `${organizePagesList.length} pages`;
    grid.innerHTML = "";

    organizePagesList.forEach((page, currentIdx) => {
        const card = document.createElement("div");
        card.className = "pdf-card";
        card.innerHTML = `
            <div class="pdf-card-thumb">
                <img src="${page.thumbnail}" alt="Page ${page.display_num}" style="transform: rotate(${page.rotation}deg);">
            </div>
            <div class="pdf-card-body" style="padding: 10px;">
                <div class="pdf-card-title">Page ${currentIdx + 1} <small style="color:var(--text-muted);">(Orig #${page.display_num})</small></div>
            </div>
            <div class="pdf-card-actions">
                <div>
                    <button type="button" class="card-btn" onclick="moveOrganizePage(${currentIdx}, -1)" ${currentIdx === 0 ? "disabled" : ""} title="Move left">&larr;</button>
                    <button type="button" class="card-btn" onclick="moveOrganizePage(${currentIdx}, 1)" ${currentIdx === organizePagesList.length - 1 ? "disabled" : ""} title="Move right">&rarr;</button>
                    <button type="button" class="card-btn" onclick="rotateOrganizePage(${currentIdx})" title="Rotate 90°">&#8635;</button>
                </div>
                <button type="button" class="card-btn card-btn-danger" onclick="deleteOrganizePage(${currentIdx})" title="Delete Page">&#10005;</button>
            </div>
        `;
        grid.appendChild(card);
    });
}

function moveOrganizePage(idx, delta) {
    const newIdx = idx + delta;
    if (newIdx < 0 || newIdx >= organizePagesList.length) return;
    const item = organizePagesList.splice(idx, 1)[0];
    organizePagesList.splice(newIdx, 0, item);
    renderOrganizeGrid();
}

function rotateOrganizePage(idx) {
    if (organizePagesList[idx]) {
        organizePagesList[idx].rotation = (organizePagesList[idx].rotation + 90) % 360;
        renderOrganizeGrid();
    }
}

function rotateAllOrganizePages() {
    organizePagesList.forEach((p) => {
        p.rotation = (p.rotation + 90) % 360;
    });
    renderOrganizeGrid();
}

function deleteOrganizePage(idx) {
    organizePagesList.splice(idx, 1);
    renderOrganizeGrid();
}

function resetOrganize() {
    organizeCurrentFile = null;
    organizePagesList = [];
    organizeOutputBlob = null;
    document.getElementById("organize-workspace").style.display = "none";
    document.getElementById("organize-dropzone").style.display = "block";
    document.getElementById("organize-result").style.display = "none";
}

async function executeOrganize() {
    if (!organizeCurrentFile || organizePagesList.length === 0) {
        showToast("Document has no pages to save.", true);
        return;
    }

    const btn = document.getElementById("btn-do-organize");
    setButtonLoading(btn, true, "Saving...", "Save Organized PDF \u2192");

    try {
        const { PDFDocument, degrees } = window.PDFLib;
        const srcDoc = await PDFDocument.load(organizeCurrentFile.bytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();

        const indices = organizePagesList.map((p) => p.original_index);
        const copied = await outDoc.copyPages(srcDoc, indices);

        copied.forEach((page, i) => {
            const rotDelta = organizePagesList[i].rotation || 0;
            if (rotDelta) {
                const base = page.getRotation().angle || 0;
                page.setRotation(degrees((base + rotDelta) % 360));
            }
            outDoc.addPage(page);
        });

        const outBytes = await outDoc.save();
        organizeOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        organizeOutputName = `${stripExtension(organizeCurrentFile.name)}_organized.pdf`;

        const resEl = document.getElementById("organize-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>Pages Organized!</h3>
            <p>Saved <strong>${escapeHtmlStr(organizeOutputName)}</strong> with ${copied.length} pages (${formatBytes(organizeOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(organizeOutputBlob, organizeOutputName)">Download Organized PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetOrganize()">Organize Another</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Document saved!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Saving...", "Save Organized PDF \u2192");
    }
}
