// Slyce Tool: PDF to Word (.docx) (Client-Side via PDF.js text extraction + docx)

let pdfToWordFile = null;
let pdfToWordOutputBlob = null;
let pdfToWordOutputName = "document.docx";

async function handlePdfToWordFile(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
        showToast("Please select a valid PDF file.", true);
        return;
    }

    try {
        showToast("Reading PDF...");
        const info = await inspectLocalPdf(file, { withThumbnail: false });
        if (info.needsPassword) {
            showToast("This PDF is password-protected.", true);
            return;
        }
        pdfToWordFile = info;
        document.getElementById("pdf-to-word-filename").textContent = info.name;
        document.getElementById("pdf-to-word-pages").textContent = `${info.pageCount} pages`;
        document.getElementById("pdf-to-word-size").textContent = info.size_formatted;
        document.getElementById("pdf-to-word-outname").value = `${stripExtension(info.name)}.docx`;

        document.getElementById("pdf-to-word-dropzone").style.display = "none";
        document.getElementById("pdf-to-word-workspace").style.display = "block";
        document.getElementById("pdf-to-word-result").style.display = "none";
        showToast("PDF ready to convert!");
    } catch (err) {
        showToast("Error loading PDF: " + err.message, true);
    }
}

function resetPdfToWord() {
    pdfToWordFile = null;
    pdfToWordOutputBlob = null;
    document.getElementById("pdf-to-word-workspace").style.display = "none";
    document.getElementById("pdf-to-word-dropzone").style.display = "block";
    document.getElementById("pdf-to-word-result").style.display = "none";
}

// Groups PDF.js text items into ordered lines preserving vertical order and basic font size / heading cues
function extractStructuredLinesFromTextContent(textContent) {
    const items = (textContent && textContent.items) || [];
    const lines = [];

    for (const item of items) {
        const str = item.str || "";
        if (!str.trim() && !item.hasEOL) continue;
        const transform = item.transform || [1, 0, 0, 1, 0, 0];
        const x = transform[4];
        const y = transform[5];
        const fontSize = Math.max(8, Math.round(Math.hypot(transform[0], transform[1]) || item.height || 11));

        // Find existing line close in Y coordinate
        let target = lines.find((l) => Math.abs(l.y - y) <= Math.max(3, fontSize * 0.35));
        if (!target) {
            target = { y, fontSize, chunks: [] };
            lines.push(target);
        } else {
            target.fontSize = Math.max(target.fontSize, fontSize);
        }
        target.chunks.push({ x, str, fontName: item.fontName || "" });
    }

    // Top-to-bottom (higher Y first in PDF coordinate space)
    lines.sort((a, b) => b.y - a.y);

    return lines.map((line) => {
        line.chunks.sort((a, b) => a.x - b.x);
        const text = line.chunks.map((c) => c.str).join(" ").replace(/\s+/g, " ").trim();
        const isBold = line.chunks.some((c) => /bold/i.test(c.fontName));
        return {
            y: line.y,
            fontSize: line.fontSize,
            isBold,
            text
        };
    }).filter((l) => l.text.length > 0);
}

async function executePdfToWord() {
    if (!pdfToWordFile) {
        showToast("Please select a PDF file first.", true);
        return;
    }
    if (!window.docx) {
        showToast("Word generator library is not loaded.", true);
        return;
    }

    const btn = document.getElementById("btn-do-pdf-to-word");
    setButtonLoading(btn, true, "Converting to Word...", "Convert to Word (.docx) \u2192");

    try {
        const { Document, Packer, Paragraph, TextRun, HeadingLevel, PageBreak } = window.docx;
        const pdfDoc = await openPdfJsDocument(pdfToWordFile.bytes);
        const totalPages = pdfDoc.numPages;
        const children = [];

        // Estimate body font size across first few pages to identify headings cleanly
        const samplePages = [];
        const allSizes = [];
        for (let p = 1; p <= totalPages; p++) {
            const page = await pdfDoc.getPage(p);
            const tc = await page.getTextContent();
            const lines = extractStructuredLinesFromTextContent(tc);
            samplePages.push(lines);
            lines.forEach((l) => allSizes.push(l.fontSize));
        }
        await pdfDoc.destroy();

        allSizes.sort((a, b) => a - b);
        const medianSize = allSizes.length ? allSizes[Math.floor(allSizes.length / 2)] : 11;

        samplePages.forEach((lines, pageIdx) => {
            if (pageIdx > 0) {
                children.push(new Paragraph({ children: [new PageBreak()] }));
            }
            if (lines.length === 0) {
                children.push(new Paragraph({
                    children: [new TextRun({ text: "", size: 22 })]
                }));
                return;
            }

            let prevY = null;
            lines.forEach((line) => {
                const isGap = prevY !== null && (prevY - line.y) > line.fontSize * 1.9;
                const isHeading1 = line.fontSize >= medianSize * 1.45;
                const isHeading2 = !isHeading1 && line.fontSize >= medianSize * 1.22;

                const paraOpts = {
                    spacing: {
                        before: isGap ? 160 : 40,
                        after: 60
                    },
                    children: [
                        new TextRun({
                            text: line.text,
                            bold: line.isBold || isHeading1 || isHeading2,
                            font: "Calibri",
                            size: Math.min(72, Math.max(16, Math.round(line.fontSize * 2)))
                        })
                    ]
                };

                if (isHeading1) paraOpts.heading = HeadingLevel.HEADING_1;
                else if (isHeading2) paraOpts.heading = HeadingLevel.HEADING_2;

                children.push(new Paragraph(paraOpts));
                prevY = line.y;
            });
        });

        const wordDoc = new Document({
            sections: [{
                properties: {},
                children
            }]
        });

        pdfToWordOutputBlob = await Packer.toBlob(wordDoc);
        const customName = document.getElementById("pdf-to-word-outname").value.trim();
        let outName = sanitizeFilename(customName || `${stripExtension(pdfToWordFile.name)}.docx`, "document.docx");
        if (!outName.toLowerCase().endsWith(".docx")) outName += ".docx";
        pdfToWordOutputName = outName;

        const resEl = document.getElementById("pdf-to-word-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>Document Converted to Word!</h3>
            <p>Created editable Word document <strong>${escapeHtmlStr(pdfToWordOutputName)}</strong> (${formatBytes(pdfToWordOutputBlob.size)}) with ${totalPages} page(s).</p>
            <div class="result-actions">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(pdfToWordOutputBlob, pdfToWordOutputName)">Download Word Document (.docx)</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetPdfToWord()">Convert Another PDF</button>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast("PDF to Word conversion complete!");
    } catch (err) {
        showToast("Conversion error: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Converting to Word...", "Convert to Word (.docx) \u2192");
    }
}
