// Slyce Tool: ZIP Converter, Folder Flattener, Search & Replace (Client-Side via JSZip + pdf-lib)

let flattenBrowserFiles = [];
let flattenZipBlob = null;
let flattenZipName = "flattened_pdfs.zip";
let flattenMergedPdfBlob = null;
let flattenMergedPdfName = "all_in_one.pdf";

let zipSearchFileObj = null;
let zipReplaceFileObj = null;
let zipReplaceOutputBlob = null;
let zipReplaceOutputName = "updated.zip";
let zipReplaceLogBlob = null;

const ZIP_BINARY_EXTENSIONS = new Set([
    ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".tiff", ".tif", ".psd",
    ".pdf", ".pyc", ".pyo", ".pyd", ".so", ".dll", ".exe", ".bin", ".dat",
    ".zip", ".tar", ".gz", ".bz2", ".xz", ".7z", ".rar",
    ".woff", ".woff2", ".ttf", ".otf", ".eot",
    ".mp3", ".mp4", ".wav", ".avi", ".mov", ".mkv", ".flac", ".ogg", ".webm",
    ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp",
    ".class", ".jar", ".o", ".a", ".lib", ".db", ".sqlite", ".sqlite3"
]);

function setZipSubtab(tab) {
    ["flatten", "search", "replace"].forEach((name) => {
        const btn = document.getElementById(`btn-subtab-zip-${name}`);
        const panel = document.getElementById(`subtab-panel-zip-${name}`);
        if (btn) btn.classList.toggle("active", name === tab);
        if (panel) panel.style.display = name === tab ? "block" : "none";
    });
}

function getFileExtension(path) {
    const dot = path.lastIndexOf(".");
    return dot >= 0 ? path.slice(dot).toLowerCase() : "";
}

function decodeZipTextBytes(filename, uint8Bytes) {
    if (ZIP_BINARY_EXTENSIONS.has(getFileExtension(filename))) return null;
    if (!uint8Bytes || uint8Bytes.length === 0) return "";

    // Check for null byte or disallowed ASCII control characters (<32 except \t, \n, \f, \r)
    const sampleLen = Math.min(uint8Bytes.length, 65536);
    for (let i = 0; i < sampleLen; i++) {
        const b = uint8Bytes[i];
        if (b === 0) return null;
        if (b < 32 && b !== 9 && b !== 10 && b !== 12 && b !== 13) return null;
    }

    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(uint8Bytes);
    } catch (_) {
        // Check if C1 control density is too high for latin-1 text
        const checkLen = Math.min(uint8Bytes.length, 8192);
        let c1 = 0;
        for (let i = 0; i < checkLen; i++) {
            if (uint8Bytes[i] >= 0x80 && uint8Bytes[i] <= 0x9f) c1++;
        }
        if (c1 > Math.max(2, checkLen * 0.05)) return null;
        return new TextDecoder("iso-8859-1").decode(uint8Bytes);
    }
}

function makeZipSnippet(lineText, startIdx, endIdx, maxLen = 240) {
    if (lineText.length <= maxLen) return lineText;
    const half = Math.floor(maxLen / 2);
    let s = Math.max(0, startIdx - half);
    const e = Math.min(lineText.length, Math.max(s + maxLen, endIdx + half));
    if (e - s < maxLen) s = Math.max(0, e - maxLen);
    return (s > 0 ? "..." : "") + lineText.slice(s, e) + (e < lineText.length ? "..." : "");
}

function highlightZipMatch(lineText, searchTerm, caseSensitive) {
    if (!searchTerm) return escapeHtmlStr(lineText);
    const flags = caseSensitive ? "g" : "gi";
    const regex = new RegExp(escapeRegexChars(searchTerm), flags);
    let result = "";
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(lineText)) !== null) {
        result += escapeHtmlStr(lineText.slice(lastIndex, match.index));
        result += `<mark class="zip-match-highlight">${escapeHtmlStr(match[0])}</mark>`;
        lastIndex = match.index + match[0].length;
        if (match[0].length === 0) break;
    }
    result += escapeHtmlStr(lineText.slice(lastIndex));
    return result;
}

// ==========================================
// 1. FLATTEN FOLDER TO ZIP
// ==========================================
function handleBrowserFolderUpload(files) {
    flattenBrowserFiles = [];
    if (!files || files.length === 0) return;

    Array.from(files).forEach((f) => {
        if (isPdfFile(f)) {
            flattenBrowserFiles.push(f);
        }
    });

    const infoEl = document.getElementById("folder-upload-info");
    if (flattenBrowserFiles.length > 0) {
        infoEl.innerHTML = `Selected <strong>${flattenBrowserFiles.length}</strong> PDF(s) from folder.`;
        infoEl.style.color = "#10b981";
    } else {
        infoEl.textContent = "No PDF files found in the selected folder.";
        infoEl.style.color = "#ef4444";
    }
}

async function executeFlattenFolder() {
    if (flattenBrowserFiles.length === 0) {
        showToast("Please choose a folder containing PDF files.", true);
        return;
    }

    const conflict = document.getElementById("flatten-conflict").value;
    const mergeAll = document.getElementById("flatten-merge-all").checked;
    const btn = document.getElementById("btn-do-flatten-folder");
    setButtonLoading(btn, true, "Flattening...", "Flatten into Single Folder \u2192");

    try {
        const sorted = [...flattenBrowserFiles].sort((a, b) => {
            const pa = (a.webkitRelativePath || a.name).toLowerCase();
            const pb = (b.webkitRelativePath || b.name).toLowerCase();
            return pa.localeCompare(pb);
        });

        const firstRel = sorted[0].webkitRelativePath || "";
        const rootFolder = firstRel.includes("/") ? sanitizeFilename(firstRel.split("/")[0], "flattened_pdfs") : "flattened_pdfs";

        const zip = new window.JSZip();
        const usedNames = new Set();
        const seenLowerCount = {};
        const processed = [];

        const { PDFDocument } = window.PDFLib;
        const mergedPdf = mergeAll ? await PDFDocument.create() : null;

        for (const file of sorted) {
            const relPath = file.webkitRelativePath || file.name;
            const slashIdx = relPath.lastIndexOf("/");
            const relDir = slashIdx >= 0 ? relPath.slice(0, slashIdx) : "";
            const baseName = file.name;
            const extDot = baseName.lastIndexOf(".");
            const stem = extDot >= 0 ? baseName.slice(0, extDot) : baseName;
            const ext = extDot >= 0 ? baseName.slice(extDot) : "";

            let flatName = baseName;
            if (conflict === "prefix" && relDir) {
                const prefix = relDir.replace(/[\\/]+/g, "_").replace(/^_+|_+$/g, "");
                flatName = prefix ? `${prefix}_${baseName}` : baseName;
            } else if (conflict === "numbered") {
                const key = baseName.toLowerCase();
                const count = seenLowerCount[key] || 0;
                flatName = count === 0 ? baseName : `${stem} (${count})${ext}`;
                seenLowerCount[key] = count + 1;
            }

            if (conflict !== "overwrite") {
                let candidate = flatName;
                let counter = 1;
                while (usedNames.has(candidate.toLowerCase())) {
                    const fDot = flatName.lastIndexOf(".");
                    const fStem = fDot >= 0 ? flatName.slice(0, fDot) : flatName;
                    const fExt = fDot >= 0 ? flatName.slice(fDot) : "";
                    candidate = `${fStem} (${counter})${fExt}`;
                    counter++;
                }
                flatName = candidate;
            }
            usedNames.add(flatName.toLowerCase());

            const bytes = await readFileAsUint8Array(file);
            zip.file(flatName, bytes);
            processed.push({
                original_rel_path: relPath,
                flat_filename: flatName,
                size_formatted: formatBytes(bytes.byteLength)
            });

            if (mergedPdf) {
                try {
                    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
                    const copied = await mergedPdf.copyPages(src, src.getPageIndices());
                    copied.forEach((p) => mergedPdf.addPage(p));
                } catch (_) {
                    // Skip unreadable PDF from combined merge while keeping it in ZIP
                }
            }
        }

        flattenMergedPdfBlob = null;
        if (mergedPdf && mergedPdf.getPageCount() > 0) {
            const mergedBytes = await mergedPdf.save();
            flattenMergedPdfBlob = new Blob([mergedBytes], { type: "application/pdf" });
            flattenMergedPdfName = `${rootFolder}_all_in_one.pdf`;
            zip.file(flattenMergedPdfName, mergedBytes);
        }

        flattenZipBlob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
        flattenZipName = `${rootFolder}_single_folder.zip`;

        let downloadButtons = `<button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(flattenZipBlob, flattenZipName)">Download Single Folder (ZIP)</button>`;
        if (flattenMergedPdfBlob) {
            downloadButtons += `<button type="button" class="btn btn-outline btn-lg" style="border-color:var(--primary); color:var(--primary);" onclick="downloadBlob(flattenMergedPdfBlob, flattenMergedPdfName)">Download All-in-One PDF (${formatBytes(flattenMergedPdfBlob.size)})</button>`;
        }

        const resEl = document.getElementById("flatten-folder-result");
        resEl.innerHTML = `
            <div class="result-icon-success"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
            <h3>All PDFs Flattened into Single Folder!</h3>
            <p>Consolidated <strong>${processed.length}</strong> PDF file(s) into one flat ZIP (${formatBytes(flattenZipBlob.size)}).</p>
            <div class="result-actions" style="flex-wrap: wrap; gap: 12px;">
                ${downloadButtons}
            </div>
            <div style="text-align: left; background: var(--bg-page); border: 1px solid var(--border-color); border-radius: 8px; padding: 14px; max-height: 200px; overflow-y: auto; margin-top: 24px; font-size: 13px;">
                <strong>Flattened Files (${processed.length}):</strong>
                <ul style="margin-left: 20px; margin-top: 6px;">
                    ${processed.map((f) => `<li><code>${escapeHtmlStr(f.original_rel_path)}</code> &rarr; <strong>${escapeHtmlStr(f.flat_filename)}</strong> (${f.size_formatted})</li>`).join("")}
                </ul>
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast(`Flattened ${processed.length} PDF file(s)!`);
    } catch (err) {
        showToast("Error flattening folder: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Flattening...", "Flatten into Single Folder \u2192");
    }
}

// ==========================================
// 2. SEARCH IN ZIP
// ==========================================
function handleZipSearchFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".zip")) {
        showToast("Please select a valid .zip archive.", true);
        return;
    }
    zipSearchFileObj = file;
    document.getElementById("zip-search-filename").textContent = file.name;
    document.getElementById("zip-search-filesize").textContent = formatBytes(file.size);
    document.getElementById("zip-search-dropzone").style.display = "none";
    document.getElementById("zip-search-workspace").style.display = "block";
    document.getElementById("zip-search-result").style.display = "none";
    setTimeout(() => document.getElementById("zip-search-term").focus(), 50);
}

function resetZipSearch() {
    zipSearchFileObj = null;
    document.getElementById("zip-search-file-input").value = "";
    document.getElementById("zip-search-workspace").style.display = "none";
    document.getElementById("zip-search-dropzone").style.display = "block";
    document.getElementById("zip-search-result").style.display = "none";
    document.getElementById("zip-search-result").innerHTML = "";
}

async function executeZipSearch() {
    if (!zipSearchFileObj) {
        showToast("Please select a .zip archive first.", true);
        return;
    }
    const term = document.getElementById("zip-search-term").value;
    if (!term) {
        showToast("Please enter a search term.", true);
        document.getElementById("zip-search-term").focus();
        return;
    }
    const caseSensitive = document.getElementById("zip-search-case").checked;
    const btn = document.getElementById("btn-do-zip-search");
    setButtonLoading(btn, true, "Searching Archive...", "Search in ZIP \u2192");

    try {
        const zip = await window.JSZip.loadAsync(zipSearchFileObj);
        const regex = new RegExp(escapeRegexChars(term), caseSensitive ? "g" : "gi");

        const matches = [];
        const matchedFiles = new Set();
        let scannedFiles = 0;
        let skippedBinaryFiles = 0;
        let totalMatches = 0;
        let matchedLines = 0;
        let truncated = false;
        const maxResults = 2000;

        for (const [entryPath, entry] of Object.entries(zip.files)) {
            if (entry.dir) continue;
            const rawBytes = await entry.async("uint8array");
            const text = decodeZipTextBytes(entryPath, rawBytes);
            if (text === null) {
                skippedBinaryFiles++;
                continue;
            }
            scannedFiles++;

            const lines = text.split(/\r\n|\n|\r/);
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                regex.lastIndex = 0;
                const found = line.match(regex);
                if (!found) continue;

                matchedLines++;
                totalMatches += found.length;
                matchedFiles.add(entryPath);

                if (matches.length < maxResults) {
                    regex.lastIndex = 0;
                    const first = regex.exec(line);
                    const start = first ? first.index : 0;
                    const end = first ? start + first[0].length : start;
                    matches.push({
                        file_path: entryPath,
                        line_number: i + 1,
                        line_text: makeZipSnippet(line, start, end)
                    });
                } else {
                    truncated = true;
                }
            }
        }

        const resEl = document.getElementById("zip-search-result");
        let rowsHtml = "";
        if (matches.length === 0) {
            rowsHtml = `<div class="diff-empty-msg">No matches found for <code>${escapeHtmlStr(term)}</code> across ${scannedFiles} readable file(s).</div>`;
        } else {
            rowsHtml = `
                <div class="zip-results-table-wrap">
                    <table class="zip-results-table">
                        <thead>
                            <tr>
                                <th>Relative File Path</th>
                                <th style="width: 80px;">Line</th>
                                <th>Matching Snippet</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${matches.map((m) => `
                                <tr>
                                    <td class="zip-file-cell"><code>${escapeHtmlStr(m.file_path)}</code></td>
                                    <td class="zip-line-cell"><span class="badge badge-light">${m.line_number}</span></td>
                                    <td class="zip-snippet-cell"><code>${highlightZipMatch(m.line_text, term, caseSensitive)}</code></td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }

        const truncNote = truncated
            ? `<p style="font-size: 12.5px; color: var(--text-muted); margin-top: 10px;">Showing the first ${matches.length} matching lines out of ${matchedLines} matched lines.</p>`
            : "";

        resEl.innerHTML = `
            <div class="compare-metrics-bar">
                <div class="metric-card"><span class="metric-title">Total Matches</span><span class="metric-val">${totalMatches}</span></div>
                <div class="metric-card"><span class="metric-title">Matched Files</span><span class="metric-val">${matchedFiles.size}</span></div>
                <div class="metric-card"><span class="metric-title">Text Files Scanned</span><span class="metric-val">${scannedFiles}</span></div>
                <div class="metric-card"><span class="metric-title">Binary Files Skipped</span><span class="metric-val">${skippedBinaryFiles}</span></div>
            </div>
            <div class="diff-viewer-card">
                <div class="diff-viewer-header">
                    <div>
                        <strong>Search Results in ${escapeHtmlStr(zipSearchFileObj.name)}</strong>
                        <span style="color: var(--text-muted); font-size: 13px; margin-left: 10px;">${matchedLines} line(s) matched across ${matchedFiles.size} file(s)</span>
                    </div>
                </div>
                ${rowsHtml}
                ${truncNote}
            </div>
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast(`Found ${totalMatches} match(es) across ${matchedFiles.size} file(s).`);
    } catch (err) {
        showToast("Error searching ZIP: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Searching Archive...", "Search in ZIP \u2192");
    }
}

// ==========================================
// 3. SEARCH & REPLACE IN ZIP (with downloadable changes_log.txt)
// ==========================================
function handleZipReplaceFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".zip")) {
        showToast("Please select a valid .zip archive.", true);
        return;
    }
    zipReplaceFileObj = file;
    document.getElementById("zip-replace-filename").textContent = file.name;
    document.getElementById("zip-replace-filesize").textContent = formatBytes(file.size);
    document.getElementById("zip-replace-dropzone").style.display = "none";
    document.getElementById("zip-replace-workspace").style.display = "block";
    document.getElementById("zip-replace-result").style.display = "none";
    setTimeout(() => document.getElementById("zip-replace-search").focus(), 50);
}

function resetZipReplace() {
    zipReplaceFileObj = null;
    zipReplaceOutputBlob = null;
    zipReplaceLogBlob = null;
    document.getElementById("zip-replace-file-input").value = "";
    document.getElementById("zip-replace-workspace").style.display = "none";
    document.getElementById("zip-replace-dropzone").style.display = "block";
    document.getElementById("zip-replace-result").style.display = "none";
    document.getElementById("zip-replace-result").innerHTML = "";
}

async function executeZipReplace() {
    if (!zipReplaceFileObj) {
        showToast("Please select a .zip archive first.", true);
        return;
    }
    const searchText = document.getElementById("zip-replace-search").value;
    const replaceWith = document.getElementById("zip-replace-with").value;
    if (!searchText) {
        showToast("Please enter the search text to replace.", true);
        document.getElementById("zip-replace-search").focus();
        return;
    }
    const caseSensitive = document.getElementById("zip-replace-case").checked;
    const btn = document.getElementById("btn-do-zip-replace");
    setButtonLoading(btn, true, "Replacing & Packaging ZIP...", "Search & Replace in ZIP \u2192");

    try {
        const zipIn = await window.JSZip.loadAsync(zipReplaceFileObj);
        const zipOut = new window.JSZip();
        const pattern = new RegExp(escapeRegexChars(searchText), caseSensitive ? "g" : "gi");

        const changes = [];
        const modifiedFiles = new Set();
        let scannedFiles = 0;
        let skippedBinaryFiles = 0;
        let totalReplacements = 0;

        for (const [entryPath, entry] of Object.entries(zipIn.files)) {
            if (entry.dir) {
                zipOut.folder(entryPath);
                continue;
            }
            if (entryPath === "changes_log.txt") continue;

            const rawBytes = await entry.async("uint8array");
            const text = decodeZipTextBytes(entryPath, rawBytes);
            if (text === null) {
                skippedBinaryFiles++;
                zipOut.file(entryPath, rawBytes, { date: entry.date });
                continue;
            }
            scannedFiles++;

            // Preserve line endings accurately
            const parts = text.match(/[^\r\n]*(\r\n|\n|\r|$)/g) || [];
            const newParts = [];
            let fileChanged = false;
            let lineNum = 0;

            for (const segment of parts) {
                if (segment === "") continue;
                lineNum++;
                let body = segment;
                let ending = "";
                if (segment.endsWith("\r\n")) {
                    body = segment.slice(0, -2);
                    ending = "\r\n";
                } else if (segment.endsWith("\n") || segment.endsWith("\r")) {
                    body = segment.slice(0, -1);
                    ending = segment.slice(-1);
                }

                let count = 0;
                const newBody = body.replace(pattern, () => {
                    count++;
                    return replaceWith;
                });

                if (count > 0) {
                    fileChanged = true;
                    modifiedFiles.add(entryPath);
                    totalReplacements += count;
                    changes.push({
                        file_path: entryPath,
                        line_number: lineNum,
                        before: body,
                        after: newBody
                    });
                    newParts.push(newBody + ending);
                } else {
                    newParts.push(segment);
                }
            }

            if (fileChanged) {
                zipOut.file(entryPath, newParts.join(""), { date: entry.date });
            } else {
                zipOut.file(entryPath, rawBytes, { date: entry.date });
            }
        }

        // Build plain-text change log
        const now = new Date().toISOString().replace("T", " ").slice(0, 19);
        const logLines = [
            "Slyce ZIP Search & Replace - Changes Log",
            "=".repeat(64),
            `Timestamp              : ${now}`,
            `Source Archive         : ${zipReplaceFileObj.name}`,
            `Search Text            : ${searchText}`,
            `Replace With           : ${replaceWith}`,
            `Case-Sensitive         : ${caseSensitive ? "Yes" : "No"}`,
            "-".repeat(64),
            "Summary:",
            `  Text Files Scanned   : ${scannedFiles}`,
            `  Binary Files Skipped : ${skippedBinaryFiles}`,
            `  Files Modified       : ${modifiedFiles.size}`,
            `  Lines Modified       : ${changes.length}`,
            `  Total Replacements   : ${totalReplacements}`,
            "=".repeat(64),
            ""
        ];

        if (changes.length === 0) {
            logLines.push("No matching text was found. All files were preserved unchanged.");
        } else {
            changes.forEach((ch, idx) => {
                logLines.push(`[${idx + 1}] ${ch.file_path} (Line ${ch.line_number})`);
                logLines.push(`    Before: ${ch.before}`);
                logLines.push(`    After : ${ch.after}`);
                logLines.push("");
            });
        }

        const logContent = logLines.join("\n");
        zipReplaceLogBlob = new Blob([logContent], { type: "text/plain;charset=utf-8" });
        zipOut.file("changes_log.txt", logContent);

        zipReplaceOutputBlob = await zipOut.generateAsync({ type: "blob", compression: "DEFLATE" });
        zipReplaceOutputName = `${stripExtension(zipReplaceFileObj.name)}_replaced.zip`;

        const previewChanges = changes.slice(0, 300);
        let previewHtml = "";
        if (previewChanges.length > 0) {
            previewHtml = `
                <div class="zip-replace-preview">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                        <strong>Changes Preview (${changes.length} line(s) across ${modifiedFiles.size} file(s))</strong>
                        <span style="font-size:12px; color:var(--text-muted);">Full details saved in <code>changes_log.txt</code> at ZIP root</span>
                    </div>
                    <div class="zip-results-table-wrap" style="max-height: 320px;">
                        <table class="zip-results-table">
                            <thead>
                                <tr>
                                    <th>File &amp; Line</th>
                                    <th>Before &rarr; After</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${previewChanges.map((ch) => `
                                    <tr>
                                        <td class="zip-file-cell">
                                            <code>${escapeHtmlStr(ch.file_path)}</code><br>
                                            <span class="badge badge-light" style="margin-top:4px;">Line ${ch.line_number}</span>
                                        </td>
                                        <td class="zip-diff-cell">
                                            <div class="diff-line delete">- ${escapeHtmlStr(ch.before)}</div>
                                            <div class="diff-line insert">+ ${escapeHtmlStr(ch.after)}</div>
                                        </td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                    ${changes.length > 300 ? `<p style="font-size: 12px; color: var(--text-muted); margin-top: 8px;">Showing first 300 modifications; all ${changes.length} changes are in <code>changes_log.txt</code>.</p>` : ""}
                </div>
            `;
        } else {
            previewHtml = `<div class="diff-empty-msg" style="margin-top: 16px;">No matching text found; all original files were preserved and <code>changes_log.txt</code> was added at the root.</div>`;
        }

        const resEl = document.getElementById("zip-replace-result");
        resEl.innerHTML = `
            <div class="result-icon-success">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3>ZIP Search &amp; Replace Complete!</h3>
            <p>Modified <strong>${changes.length}</strong> line(s) (${totalReplacements} replacement(s)) across <strong>${modifiedFiles.size}</strong> file(s). Preserved ${skippedBinaryFiles} binary file(s) and included <code>changes_log.txt</code> inside <strong>${escapeHtmlStr(zipReplaceOutputName)}</strong> (${formatBytes(zipReplaceOutputBlob.size)}).</p>
            <div class="result-actions" style="flex-wrap: wrap;">
                <button type="button" class="btn btn-primary btn-lg" onclick="downloadBlob(zipReplaceOutputBlob, zipReplaceOutputName)">Download Updated ZIP</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="downloadBlob(zipReplaceLogBlob, 'changes_log.txt')">Download Change Log (.txt)</button>
                <button type="button" class="btn btn-outline btn-lg" onclick="resetZipReplace()">Process Another ZIP</button>
            </div>
            ${previewHtml}
        `;
        resEl.style.display = "block";
        resEl.scrollIntoView({ behavior: "smooth" });
        showToast(`Updated ${modifiedFiles.size} file(s), ${changes.length} line(s)!`);
    } catch (err) {
        showToast("Error processing ZIP: " + err.message, true);
    } finally {
        setButtonLoading(btn, false, "Replacing & Packaging ZIP...", "Search & Replace in ZIP \u2192");
    }
}
