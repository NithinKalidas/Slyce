// Slyce Tool: Rotate PDF (Client-Side via pdf-lib + PDF.js)

let rotateCurrentFile = null;
let rotatePageRotations = {};
let rotateThumbnails = [];
let rotateOutputBlob = null;
let rotateOutputName = "rotated.pdf";

async function handleRotateFile(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
        showToast("Please choose a valid PDF file.", true);
        return;
    }

    showToast("Generating page previews...");
    try {
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        rotateCurrentFile = info;
        rotatePageRotations = {};

        document.getElementById("rotate-filename").textContent = info.name;
        document.getElementById("rotate-page-count").textContent = `${info.pageCount} pages`;
        document.getElementById("rotate-loaded-count").textContent = info.pageCount;

        document.getElementById("rotate-dropzone").style.display = "none";
        document.getElementById("rotate-workspace").style.display = "block";
        document.getElementById("rotate-result").style.display = "none";

        rotateThumbnails = await renderPdfThumbnails(info.bytes, 0.34);
        renderRotateGrid();
        showToast("Pages loaded! Click rotation buttons to rotate.");
    } catch (err) {
        showToast("Error loading PDF: " + err.message, true);
    }
}

function renderRotateGrid() {
    const grid = document.getElementById("rotate-thumbnails-grid");
    grid.innerHTML = "";

    rotateThumbnails.forEach((thumb, idx) => {
        const curRot = rotatePageRotations[idx] || 0;
        const card = document.createElement("div");
        card.className = "rotate-card";
        card.id = `rot-card-${idx}`;
        card.innerHTML = `
            <span class="rotate-badge-val" id="rot-badge-${idx}">${curRot}°</span>
            <div class="rotate-thumb-wrap">
                <img id="rot-img-${idx}" class="rotate-thumb-img" src="${thumb.thumbnail}" alt="Page ${idx + 1}" style="transform: rotate(${curRot}deg);">
            </div>
            <div class="rotate-card-footer">
                <span class="rotate-page-pill">Page ${idx + 1}</span>
                <div class="rotate-btn-group">
                    <button type="button" class="rotate-btn-icon" onclick="rotateSinglePage(${idx}, -90)" title="Rotate Left 90°">↺</button>
                    <button type="button" class="rotate-btn-icon" onclick="rotateSinglePage(${idx}, 90)" title="Rotate Right 90°">↻</button>
                    <button type="button" class="rotate-btn-icon" onclick="rotateSinglePage(${idx}, 180)" title="Flip 180°">180°</button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

function rotateSinglePage(pageIdx, angleDelta) {
    const prev = rotatePageRotations[pageIdx] || 0;
    const next = (prev + angleDelta + 360) % 360;
    rotatePageRotations[pageIdx] = next;

    const img = document.getElementById(`rot-img-${pageIdx}`);
    const badge = document.getElementById(`rot-badge-${pageIdx}`);
    if (img) img.style.transform = `rotate(${next}deg)`;
    if (badge) badge.textContent = `${next}°`;
}

function rotateAllPages(angleDelta) {
    rotateThumbnails.forEach((_, idx) => rotateSinglePage(idx, angleDelta));
    showToast(`Rotated all pages by ${angleDelta > 0 ? "+" : ""}${angleDelta}°`);
}

function resetRotations() {
    rotatePageRotations = {};
    rotateThumbnails.forEach((_, idx) => {
        const img = document.getElementById(`rot-img-${idx}`);
        const badge = document.getElementById(`rot-badge-${idx}`);
        if (img) img.style.transform = "rotate(0deg)";
        if (badge) badge.textContent = "0°";
    });
    showToast("All page rotations reset to 0°");
}

function resetRotateFile() {
    rotateCurrentFile = null;
    rotatePageRotations = {};
    rotateThumbnails = [];
    rotateOutputBlob = null;
    document.getElementById("rotate-workspace").style.display = "none";
    document.getElementById("rotate-dropzone").style.display = "block";
    document.getElementById("rotate-result").style.display = "none";
}

async function executeRotatePdf() {
    if (!rotateCurrentFile) {
        showToast("Please select a PDF file first.", true);
        return;
    }

    const btn = document.getElementById("btn-do-rotate");
    setButtonLoading(btn, true, "Saving Rotated PDF...", "Save Rotated PDF \u2192");

    try {
        const { PDFDocument, degrees } = window.PDFLib;
        const pdfDoc = await PDFDocument.load(rotateCurrentFile.bytes, { ignoreEncryption: true });
        const pages = pdfDoc.getPages();

        pages.forEach((page, idx) => {
            const delta = rotatePageRotations[idx] || 0;
            if (delta) {
                const currentAngle = page.getRotation().angle || 0;
                page.setRotation(degrees((currentAngle + delta) % 360));
            }
        });

        const outBytes = await pdfDoc.save();
        rotateOutputBlob = new Blob([outBytes], { type: "application/pdf" });
        rotateOutputName = `${stripExtension(rotateCurrentFile.name)}_rotated.pdf`;

        const resEl = document.getElementById("rotate-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>PDF Rotated Successfully!</h3>
            <p>Saved updated document <strong>${escapeHtmlStr(rotateOutputName)}</strong> (${formatBytes(rotateOutputBlob.size)}).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(rotateOutputBlob, rotateOutputName)">Download Rotated PDF</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetRotateFile()">Rotate Another Document</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("Rotated PDF ready for download!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Saving Rotated PDF...", "Save Rotated PDF \u2192");
    }
}
