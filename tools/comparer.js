// Slyce Tool: Compare PDF (Client-Side via PDF.js text diff + pdf-lib report)

let compareFileA = null;
let compareFileB = null;
let compareDiffData = null;
let compareReportBlob = null;
let compareReportName = "comparison_report.pdf";

async function handleCompareFileA(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
        showToast("Please choose a valid PDF for Document A.", true);
        return;
    }
    try {
        showToast("Loading Document A...");
        compareFileA = await inspectLocalPdf(file, { withThumbnail: false });
        if (compareFileA.needsPassword) {
            compareFileA = null;
            showToast("Document A is password-protected.", true);
            return;
        }
        document.getElementById("compare-label-a").textContent = compareFileA.name;
        document.getElementById("compare-sub-a").textContent = `${compareFileA.pageCount} pages • ${compareFileA.size_formatted}`;
        checkCompareReady();
        showToast("Document A ready!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

async function handleCompareFileB(file) {
    if (!file) return;
    if (!isPdfFile(file)) {
        showToast("Please choose a valid PDF for Document B.", true);
        return;
    }
    try {
        showToast("Loading Document B...");
        compareFileB = await inspectLocalPdf(file, { withThumbnail: false });
        if (compareFileB.needsPassword) {
            compareFileB = null;
            showToast("Document B is password-protected.", true);
            return;
        }
        document.getElementById("compare-label-b").textContent = compareFileB.name;
        document.getElementById("compare-sub-b").textContent = `${compareFileB.pageCount} pages • ${compareFileB.size_formatted}`;
        checkCompareReady();
        showToast("Document B ready!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    }
}

function checkCompareReady() {
    const trigger = document.getElementById("compare-trigger-row");
    trigger.style.display = compareFileA && compareFileB ? "flex" : "none";
}

async function extractPageLinesForCompare(pdfJsDoc, pageNum) {
    const page = await pdfJsDoc.getPage(pageNum);
    const tc = await page.getTextContent();
    const lines = [];
    for (const item of tc.items || []) {
        const str = item.str || "";
        if (!str.trim()) continue;
        const y = item.transform ? item.transform[5] : 0;
        const x = item.transform ? item.transform[4] : 0;
        let row = lines.find((l) => Math.abs(l.y - y) <= 4);
        if (!row) {
            row = { y, parts: [] };
            lines.push(row);
        }
        row.parts.push({ x, str });
    }
    lines.sort((a, b) => b.y - a.y);
    return lines
        .map((row) => {
            row.parts.sort((a, b) => a.x - b.x);
            return row.parts.map((p) => p.str).join(" ").replace(/\s+/g, " ").trim();
        })
        .filter(Boolean);
}

// LCS-based line diff (bounded for huge pages so mobile stays snappy)
function computeLineDiff(linesA, linesB) {
    const n = linesA.length;
    const m = linesB.length;
    if (n * m > 400000) {
        const setA = new Set(linesA);
        const setB = new Set(linesB);
        const out = [];
        linesA.forEach((l) => out.push({ type: setB.has(l) ? "equal" : "delete", text: l }));
        linesB.forEach((l) => {
            if (!setA.has(l)) out.push({ type: "insert", text: l });
        });
        return out;
    }

    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            if (linesA[i] === linesB[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
            else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }

    const result = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (linesA[i] === linesB[j]) {
            result.push({ type: "equal", text: linesA[i] });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            result.push({ type: "delete", text: linesA[i] });
            i++;
        } else {
            result.push({ type: "insert", text: linesB[j] });
            j++;
        }
    }
    while (i < n) result.push({ type: "delete", text: linesA[i++] });
    while (j < m) result.push({ type: "insert", text: linesB[j++] });
    return result;
}

function sanitizePdfReportText(str) {
    // WinAnsi standard font safety
    return String(str || "").replace(/[^\x20-\x7E]/g, " ");
}

async function generateComparisonReportPdf(summary) {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

    let page = doc.addPage([595, 842]);
    // Header bar
    page.drawRectangle({ x: 0, y: 767, width: 595, height: 75, color: rgb(0.12, 0.15, 0.22) });
    page.drawText("Slyce PDF Comparison Report", { x: 40, y: 796, size: 20, font: fontBold, color: rgb(1, 1, 1) });

    // File info box
    page.drawRectangle({ x: 40, y: 668, width: 515, height: 74, color: rgb(0.96, 0.97, 0.99), borderColor: rgb(0.85, 0.88, 0.92), borderWidth: 1 });
    page.drawText(sanitizePdfReportText(`Document A (Original): ${summary.file_a_name} (${summary.file_a_pages} pages)`), {
        x: 55, y: 712, size: 10.5, font, color: rgb(0.2, 0.2, 0.2)
    });
    page.drawText(sanitizePdfReportText(`Document B (Modified): ${summary.file_b_name} (${summary.file_b_pages} pages)`), {
        x: 55, y: 688, size: 10.5, font, color: rgb(0.2, 0.2, 0.2)
    });

    // Metric cards
    const metrics = [
        ["Similarity", `${summary.similarity_score}%`, summary.similarity_score > 80 ? rgb(0.05, 0.6, 0.35) : rgb(0.85, 0.35, 0.1)],
        ["Identical Pages", `${summary.identical_pages} of ${summary.total_pages}`, rgb(0.1, 0.4, 0.8)],
        ["Added Words", `+${summary.total_added_words}`, rgb(0.1, 0.65, 0.3)],
        ["Deleted Words", `-${summary.total_deleted_words}`, rgb(0.85, 0.2, 0.2)]
    ];

    metrics.forEach(([label, val, col], idx) => {
        const cx = 40 + idx * 130;
        page.drawRectangle({ x: cx, y: 590, width: 120, height: 58, color: rgb(1, 1, 1), borderColor: rgb(0.85, 0.88, 0.92), borderWidth: 1 });
        page.drawText(label, { x: cx + 10, y: 628, size: 8.5, font, color: rgb(0.4, 0.4, 0.4) });
        page.drawText(val, { x: cx + 10, y: 604, size: 14.5, font: fontBold, color: col });
    });

    page.drawText("Page-by-Page Comparison Details:", { x: 40, y: 554, size: 12.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });

    let currY = 510;
    for (const pInfo of summary.page_diffs) {
        if (currY < 60) {
            page = doc.addPage([595, 842]);
            currY = 780;
        }
        const statusText = pInfo.is_identical
            ? "MATCH (Identical)"
            : `MODIFIED (${pInfo.similarity}% match, +${pInfo.added_words} / -${pInfo.deleted_words} words)`;
        const statusCol = pInfo.is_identical ? rgb(0.1, 0.65, 0.3) : rgb(0.85, 0.3, 0.1);
        const bgCol = pInfo.is_identical ? rgb(0.98, 0.98, 0.98) : rgb(1.0, 0.97, 0.96);

        page.drawRectangle({ x: 40, y: currY, width: 515, height: 32, color: bgCol, borderColor: rgb(0.9, 0.9, 0.9), borderWidth: 1 });
        page.drawText(`Page ${pInfo.page_num}`, { x: 54, y: currY + 11, size: 10.5, font: fontBold, color: rgb(0.1, 0.1, 0.1) });
        page.drawText(statusText, { x: 130, y: currY + 11, size: 10, font, color: statusCol });
        currY -= 40;
    }

    const bytes = await doc.save();
    return new Blob([bytes], { type: "application/pdf" });
}

async function executeComparePdfs() {
    if (!compareFileA || !compareFileB) {
        showToast("Please select both Document A and Document B to compare.", true);
        return;
    }

    const btn = document.getElementById("btn-do-compare");
    setButtonLoading(btn, true, "Analyzing Differences...", "Compare Documents \u2192");

    let docA = null;
    let docB = null;
    try {
        docA = await openPdfJsDocument(compareFileA.bytes);
        docB = await openPdfJsDocument(compareFileB.bytes);
        const lenA = docA.numPages;
        const lenB = docB.numPages;
        const maxPages = Math.max(lenA, lenB);

        const pageDiffs = [];
        let totalAdded = 0;
        let totalDeleted = 0;
        let identicalPages = 0;
        let simSum = 0;

        for (let p = 1; p <= maxPages; p++) {
            const linesA = p <= lenA ? await extractPageLinesForCompare(docA, p) : [];
            const linesB = p <= lenB ? await extractPageLinesForCompare(docB, p) : [];
            const diffLines = computeLineDiff(linesA, linesB);

            let pageAdded = 0;
            let pageDeleted = 0;
            let equalLines = 0;
            diffLines.forEach((d) => {
                if (d.type === "insert") pageAdded += d.text.split(/\s+/).filter(Boolean).length;
                else if (d.type === "delete") pageDeleted += d.text.split(/\s+/).filter(Boolean).length;
                else equalLines++;
            });

            const totalLineDenom = Math.max(1, linesA.length + linesB.length);
            const simRatio = (linesA.length === 0 && linesB.length === 0) ? 1 : (2 * equalLines) / totalLineDenom;
            simSum += simRatio;

            totalAdded += pageAdded;
            totalDeleted += pageDeleted;
            const isIdentical = pageAdded === 0 && pageDeleted === 0;
            if (isIdentical) identicalPages++;

            pageDiffs.push({
                page_num: p,
                similarity: Math.round(simRatio * 1000) / 10,
                is_identical: isIdentical,
                added_words: pageAdded,
                deleted_words: pageDeleted,
                diff_lines: diffLines.slice(0, 120)
            });
        }

        const avgSimilarity = Math.round((simSum / Math.max(1, maxPages)) * 1000) / 10;
        compareDiffData = {
            file_a_name: compareFileA.name,
            file_b_name: compareFileB.name,
            file_a_pages: lenA,
            file_b_pages: lenB,
            total_pages: maxPages,
            similarity_score: avgSimilarity,
            identical_pages: identicalPages,
            modified_pages: maxPages - identicalPages,
            total_added_words: totalAdded,
            total_deleted_words: totalDeleted,
            page_diffs: pageDiffs
        };

        compareReportBlob = await generateComparisonReportPdf(compareDiffData);
        compareReportName = `${stripExtension(compareFileA.name)}_vs_${stripExtension(compareFileB.name)}_report.pdf`;

        document.getElementById("metric-similarity").textContent = `${avgSimilarity}%`;
        document.getElementById("metric-identical").textContent = `${identicalPages} / ${maxPages}`;
        document.getElementById("metric-modified").textContent = compareDiffData.modified_pages;
        document.getElementById("metric-added").textContent = `+${totalAdded}`;
        document.getElementById("metric-deleted").textContent = `-${totalDeleted}`;

        const selectEl = document.getElementById("compare-page-select");
        selectEl.innerHTML = "";
        pageDiffs.forEach((pd, idx) => {
            const opt = document.createElement("option");
            opt.value = idx;
            opt.textContent = `Page ${pd.page_num} (${pd.is_identical ? "Identical" : pd.similarity + "% match"})`;
            selectEl.appendChild(opt);
        });

        renderSelectedPageDiff(0);
        const ws = document.getElementById("compare-workspace");
        ws.style.display = "block";
        ws.scrollIntoView({ behavior: "smooth" });
        showToast("Comparison analysis complete!");
    } catch (err) {
        showToast("Error: " + err.message, true);
    } finally {
        if (docA) await docA.destroy();
        if (docB) await docB.destroy();
        setButtonLoading(btn, false, "Analyzing Differences...", "Compare Documents \u2192");
    }
}

function renderSelectedPageDiff(pageIndex) {
    const idx = parseInt(pageIndex, 10) || 0;
    if (!compareDiffData || !compareDiffData.page_diffs[idx]) return;
    const pageData = compareDiffData.page_diffs[idx];
    const badge = document.getElementById("compare-page-badge");
    const container = document.getElementById("diff-lines-container");

    if (pageData.is_identical) {
        badge.className = "badge badge-primary";
        badge.style.backgroundColor = "";
        badge.style.color = "";
        badge.textContent = "100% Match (Identical)";
    } else {
        badge.className = "badge";
        badge.style.backgroundColor = "#ef4444";
        badge.style.color = "white";
        badge.textContent = `Modified (${pageData.similarity}% match, +${pageData.added_words} / -${pageData.deleted_words} words)`;
    }

    container.innerHTML = "";
    if (pageData.diff_lines.length === 0) {
        container.innerHTML = '<div class="diff-empty-msg">No text content found on this page.</div>';
        return;
    }

    pageData.diff_lines.forEach((line) => {
        const lineEl = document.createElement("div");
        lineEl.className = `diff-line ${line.type}`;
        const prefix = line.type === "insert" ? "+ " : (line.type === "delete" ? "- " : "  ");
        lineEl.textContent = prefix + line.text;
        container.appendChild(lineEl);
    });
}

function downloadCompareReport() {
    if (compareReportBlob) {
        downloadBlob(compareReportBlob, compareReportName);
    }
}
