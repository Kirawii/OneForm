import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import pica from "pica";
import {
  createDirectoryPlan,
  cropRect,
  formatBytes,
  moveItem,
  normalizeRotation,
  numberedPdfTitle,
  pdfTitleFromFilename,
  safePdfFilename,
} from "./material-core.mjs";

const workerBlob = new Blob([globalThis.__ONEFORM_PDF_WORKER__], { type: "text/javascript" });
const workerUrl = URL.createObjectURL(workerBlob);
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
const mergeWorkerBlob = new Blob([globalThis.__ONEFORM_MERGE_WORKER__], { type: "text/javascript" });
const mergeWorkerUrl = URL.createObjectURL(mergeWorkerBlob);

const pdfInput = document.querySelector("#pdf-input");
const pdfDrop = document.querySelector("#pdf-drop");
const pdfFileList = document.querySelector("#pdf-file-list");
const pdfPagesBox = document.querySelector("#pdf-pages");
const pdfSummary = document.querySelector("#pdf-summary");
const pdfStatus = document.querySelector("#pdf-status");
const pdfDownload = document.querySelector("#pdf-download");
const pdfClear = document.querySelector("#pdf-clear");
const pdfOrganize = document.querySelector("#pdf-organize");
const pdfOutputName = document.querySelector("#pdf-output-name");
const pdfIncludeToc = document.querySelector("#pdf-include-toc");
const pdfTocPreview = document.querySelector("#pdf-toc-preview");
const pdfNumberNames = document.querySelector("#pdf-number-names");
const pdfResetNames = document.querySelector("#pdf-reset-names");
const pdfCompressOutput = document.querySelector("#pdf-compress-output");
const pdfPerformanceNote = document.querySelector("#pdf-performance-note");
const pdfProgress = document.querySelector("#pdf-progress");

const pdfFiles = new Map();
const TOC_ITEMS_PER_PAGE = 18;
const LARGE_PDF_BYTES = 80 * 1024 * 1024;
const LARGE_PDF_PAGES = 150;
let pdfPages = [];
let pageIndexById = new Map();
let draggedPageId = "";
let isExportingPdf = false;

const pdfTool = document.querySelector("#pdf-tool");
const failures = document.querySelector("#pdf-failures");
const rejected = new Set();
const pdfLimit = document.querySelector("#pdf-limit");
const sizeResult = document.querySelector("#pdf-size-result");
const scanOption = document.querySelector("#pdf-scan");
let busy = false;
let lastBytes = 0;

function checkSize() {
  const limit = pdfLimit.valueAsNumber;
  sizeResult.hidden = !lastBytes;
  const over = limit > 0 && lastBytes > limit * 1024 * 1024;
  const note = limit > 0 ? (over ? "超过上限，请缩小文件后再提交。" : "未超过上限。") : "";
  setStatus(sizeResult, "上次导出 " + formatBytes(lastBytes) + "。" + note, over);
}
pdfLimit.addEventListener("input", checkSize);

function updateControls() {
  pdfTool.setAttribute("aria-busy", String(busy));
  for (const element of pdfTool.querySelectorAll("button,input")) element.disabled = busy;
  pdfDrop.setAttribute("aria-disabled", String(busy));
  for (const card of pdfPagesBox.children) card.draggable = !busy;
  pdfDownload.disabled = busy || !pdfPages.length || rejected.size > 0;
  pdfClear.disabled = busy || (!pdfFiles.size && !rejected.size);
  failures.hidden = !rejected.size;
  failures.querySelector("p").textContent = "以下文件未加入，请重新选择可读的 PDF，或确认忽略。" + [...rejected].join("、");
}
failures.querySelector("button").onclick = () => {
  rejected.clear();
  updateControls();
  setStatus(pdfStatus, "已忽略未读取的文件。请核对材料清单。");
};

async function withPdfLock(task) {
  if (busy) return;
  busy = true;
  updateControls();
  try { await task(); }
  catch (error) {
    console.error(error);
    setStatus(pdfStatus, "无法完成操作。请检查文件并重试。", true);
  } finally {
    busy = false;
    updateControls();
  }
}

function setStatus(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle("error", error);
}

function setExportProgress(value, message) {
  pdfProgress.hidden = false;
  pdfProgress.value = Math.max(0, Math.min(100, value));
  setStatus(pdfStatus, message);
}

function progressRatio(current, total) {
  return total > 0 ? current / total : 1;
}

function showMergeProgress(progress, compress) {
  const ratio = progressRatio(progress.current, progress.total);
  if (progress.phase === "directory") {
    setExportProgress(ratio * 10, progress.total ? `正在生成目录 ${progress.current} / ${progress.total}...` : "正在准备材料...");
  } else if (progress.phase === "parsing") {
    setExportProgress(10 + ratio * 20, `正在解析文件 ${progress.current} / ${progress.total}...`);
  } else if (progress.phase === "copying") {
    setExportProgress(30 + ratio * 55, `正在批量复制页面 ${progress.current} / ${progress.total}...`);
  } else if (progress.phase === "writing") {
    const label = compress ? "正在压缩并写入文件..." : "正在快速写入文件...";
    setExportProgress(85 + ratio * 13, label);
  }
}

function mergePdfInWorker(payload, transferables) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(mergeWorkerUrl);
    worker.addEventListener("message", event => {
      if (event.data.type === "progress" && (!payload.scans || event.data.progress.phase !== "directory")) showMergeProgress(event.data.progress, payload.compress);
      if (event.data.type === "complete") {
        worker.terminate();
        resolve(new Uint8Array(event.data.bytes));
      }
      if (event.data.type === "error") {
        worker.terminate();
        reject(new Error(event.data.message));
      }
    });
    worker.addEventListener("error", event => {
      worker.terminate();
      reject(new Error(event.message || "PDF 后台任务异常结束"));
    });
    worker.postMessage(payload, transferables);
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function addPdfFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  let loaded = 0;
  setStatus(pdfStatus, `正在读取 ${files.length} 个文件...`);
  for (const file of files) {
    let task;
    try {
      if (!file.size || !(file.type === "application/pdf" || /\.pdf$/i.test(file.name))) throw Error("请选择非空 PDF");
      const bytes = new Uint8Array(await file.arrayBuffer());
      task = pdfjsLib.getDocument({ data: bytes });
      const previewDocument = await task.promise;
      if (!previewDocument.numPages) throw Error("无可用页面");
      rejected.delete(file.name);
      loaded++;
      const fileId = crypto.randomUUID();
      pdfFiles.set(fileId, {
        id: fileId,
        name: file.name,
        displayName: pdfTitleFromFilename(file.name),
        size: file.size,
        file,
        previewDocument,
      });
      for (let pageIndex = 0; pageIndex < previewDocument.numPages; pageIndex += 1) {
        pdfPages.push({ id: crypto.randomUUID(), fileId, pageIndex, rotation: 0 });
      }
    } catch {
      rejected.add(file.name);
      if (task) await task.destroy().catch(() => {});
    }
  }
  renderPdfWorkspace();
  setStatus(pdfStatus, rejected.size ? '本次已读取 ' + loaded + ' 个文件，仍有文件未加入。' : 'PDF 已读取。拖动缩略图可以调整最终顺序。', rejected.size > 0);
  pdfInput.value = "";
}

function rotateFile(fileId, amount) {
  pdfPages = pdfPages.map(page => page.fileId === fileId
    ? { ...page, rotation: normalizeRotation(page.rotation + amount) }
    : page);
  renderPdfWorkspace();
}

async function removeFile(fileId) {
  const file = pdfFiles.get(fileId);
  if (file) await file.previewDocument.destroy();
  pdfFiles.delete(fileId);
  pdfPages = pdfPages.filter(page => page.fileId !== fileId);
  renderPdfWorkspace();
}

async function clearPdfs() {
  await Promise.all([...pdfFiles.values()].map(file => file.previewDocument.destroy()));
  pdfFiles.clear();
  rejected.clear();
  lastBytes = 0;
  checkSize();
  pdfPages = [];
  renderPdfWorkspace();
  setStatus(pdfStatus, "");
}

function renderPdfFiles() {
  pdfFileList.innerHTML = [...pdfFiles.values()].map(file => {
    const count = pdfPages.filter(page => page.fileId === file.id).length;
    return `<div class="file-row" data-file-id="${file.id}">
      <div class="file-name-block">
        <label for="pdf-name-${file.id}">材料名称</label>
        <input class="file-name-input" id="pdf-name-${file.id}" data-file-name value="${escapeHtml(file.displayName)}" maxlength="80">
        <div class="file-meta" title="${escapeHtml(file.name)}">原文件：${escapeHtml(file.name)}，${count} 页，${formatBytes(file.size)}</div>
      </div>
      <div class="file-actions">
        <button class="icon-button" type="button" data-file-action="left" title="全部向左旋转" aria-label="${escapeHtml(file.displayName)} 全部向左旋转">↶</button>
        <button class="icon-button" type="button" data-file-action="right" title="全部向右旋转" aria-label="${escapeHtml(file.displayName)} 全部向右旋转">↷</button>
        <button class="icon-button danger" type="button" data-file-action="remove" title="移除文件" aria-label="移除 ${escapeHtml(file.name)}">×</button>
      </div>
    </div>`;
  }).join("");
}

function currentDirectoryPlan() {
  return createDirectoryPlan(pdfPages, [...pdfFiles.values()], pdfIncludeToc.checked, TOC_ITEMS_PER_PAGE);
}

function renderDirectoryPreview() {
  const plan = currentDirectoryPlan();
  pdfOrganize.hidden = pdfPages.length === 0;
  if (!pdfPages.length) {
    pdfTocPreview.innerHTML = "";
    return plan;
  }
  if (!pdfIncludeToc.checked) {
    pdfTocPreview.innerHTML = '<li class="toc-empty">目录已关闭，合并时不会插入目录页。</li>';
    return plan;
  }
  pdfTocPreview.innerHTML = plan.entries.map(entry => `<li data-toc-file-id="${entry.fileId}"><strong title="${escapeHtml(entry.title)}">${escapeHtml(entry.title)}</strong><span>第 ${entry.page} 页</span></li>`).join("");
  return plan;
}

function updatePageTitles(fileId) {
  const file = pdfFiles.get(fileId);
  if (!file) return;
  pdfPagesBox.querySelectorAll(`[data-file-id="${fileId}"] .page-material-title`).forEach((element, index) => {
    const pageCard = element.closest(".page-card");
    const globalIndex = [...pdfPagesBox.children].indexOf(pageCard);
    element.textContent = `${globalIndex + 1}. ${file.displayName || pdfTitleFromFilename(file.name)}`;
  });
}

function renderPdfWorkspace() {
  pageIndexById = new Map(pdfPages.map(page=>[page.id,page]));
  renderPdfFiles();
  pdfPagesBox.innerHTML = pdfPages.map((page, index) => {
    const file = pdfFiles.get(page.fileId);
    return `<article class="page-card" data-rotation="${page.rotation}" draggable="true" data-page-id="${page.id}" data-file-id="${page.fileId}">
      <div class="page-thumb"><span>正在生成缩略图</span></div>
      <div class="page-caption">
        <div><strong class="page-material-title">${index + 1}. ${escapeHtml(file?.displayName || file?.name || "PDF")}</strong><span>原文件第 ${page.pageIndex + 1} 页</span></div>
      </div>
      <div class="page-actions">
        <button class="icon-button" type="button" data-page-action="left" title="向左旋转" aria-label="第 ${index + 1} 页向左旋转">↶</button>
        <button class="icon-button" type="button" data-page-action="right" title="向右旋转" aria-label="第 ${index + 1} 页向右旋转">↷</button>
        <button class="icon-button danger" type="button" data-page-action="remove" title="删除这一页" aria-label="删除第 ${index + 1} 页">×</button>
      </div>
    </article>`;
  }).join("");
  const directoryPlan = renderDirectoryPreview();
  pdfSummary.textContent = pdfPages.length
    ? `${directoryPlan.entries.length} 个文件，共 ${pdfPages.length} 页材料${directoryPlan.directoryPageCount ? `，合并后 ${directoryPlan.totalPageCount} 页` : ""}`
    : "尚未添加 PDF";
  updateControls();
  const activeFileIds = new Set(pdfPages.map(page => page.fileId));
  const totalBytes = [...pdfFiles.values()]
    .filter(file => activeFileIds.has(file.id))
    .reduce((sum, file) => sum + file.size, 0);
  const isLarge = totalBytes >= LARGE_PDF_BYTES || pdfPages.length >= LARGE_PDF_PAGES;
  pdfPerformanceNote.hidden = !isLarge;
  pdfPerformanceNote.textContent = isLarge
    ? `当前材料约 ${formatBytes(totalBytes)}、${pdfPages.length} 页。大扫描件会占用较多内存，建议关闭压缩选项，并关闭其他大型网页后再导出。`
    : "";
  if (!isExportingPdf) pdfProgress.hidden = true;
  renderPdfThumbnails();
}

const cachedThumbs = new Map();
const queuedThumbs = new Map();
let rendering = false;
const nearPages = new IntersectionObserver(entries => {
  for (const item of entries) {
    const card = item.target;
    if (!card.isConnected || !item.isIntersecting) queuedThumbs.delete(card);
    else queuedThumbs.set(card, card.dataset.pageId);
  }
  void drawVisiblePages();
}, { rootMargin: "480px" });

function renderPdfThumbnails() {
  nearPages.disconnect();
  queuedThumbs.clear();
  const live = new Set(pdfPages.map(page => page.id + "/" + page.rotation));
  for (const key of cachedThumbs.keys()) if (!live.has(key)) cachedThumbs.delete(key);
  for (const card of pdfPagesBox.children) {
    const key = card.dataset.pageId + "/" + card.dataset.rotation;
    const saved = cachedThumbs.get(key);
    if (saved) card.querySelector(".page-thumb").replaceChildren(saved);
    else nearPages.observe(card);
  }
}

async function drawVisiblePages() {
  if (rendering) return;
  rendering = true;
  try {
    while (queuedThumbs.size) {
      const [card,id] = queuedThumbs.entries().next().value;
      queuedThumbs.delete(card);
      const entry = pageIndexById.get(id);
      const file = entry && pdfFiles.get(entry.fileId);
      if (!entry || !file || !card.isConnected) continue;
      try {
        const canvas = await drawThumbnail(file.previewDocument,entry);
        if (!card.isConnected) continue;
        cachedThumbs.set(id + "/" + entry.rotation, canvas);
        card.querySelector(".page-thumb").replaceChildren(canvas);
        nearPages.unobserve(card);
      } catch {
        const label = card.querySelector(".page-thumb span");
        if (label) label.textContent = "缩略图生成失败";
      }
    }
  } finally { rendering = false; }
}

async function drawThumbnail(previewDocument,entry) {
  const sourcePage = await previewDocument.getPage(entry.pageIndex + 1);
  const baseViewport = sourcePage.getViewport({ scale: 1, rotation: normalizeRotation(sourcePage.rotate + entry.rotation) });
  const cssScale = Math.min(144 / baseViewport.width, 176 / baseViewport.height);
  const renderScale = cssScale * Math.min(2, window.devicePixelRatio || 1);
  const viewport = sourcePage.getViewport({ scale: renderScale, rotation: normalizeRotation(sourcePage.rotate + entry.rotation) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  canvas.style.width = `${Math.ceil(baseViewport.width * cssScale)}px`;
  canvas.style.height = `${Math.ceil(baseViewport.height * cssScale)}px`;
  await sourcePage.render({ canvasContext: canvas.getContext("2d", { alpha: false }), viewport }).promise;
  sourcePage.cleanup();
  return canvas;
}

pdfFileList.addEventListener("click", event => {
  if (busy) return;
  const button = event.target.closest("[data-file-action]");
  if (!button) return;
  const fileId = button.closest("[data-file-id]").dataset.fileId;
  if (button.dataset.fileAction === "left") rotateFile(fileId, -90);
  if (button.dataset.fileAction === "right") rotateFile(fileId, 90);
  if (button.dataset.fileAction === "remove") void withPdfLock(()=>removeFile(fileId));
});

pdfFileList.addEventListener("input", event => {
  if (busy) return;
  const input = event.target.closest("[data-file-name]");
  if (!input) return;
  const fileId = input.closest("[data-file-id]").dataset.fileId;
  const file = pdfFiles.get(fileId);
  if (!file) return;
  file.displayName = input.value;
  updatePageTitles(fileId);
  renderDirectoryPreview();
});

pdfPagesBox.addEventListener("click", event => {
  if (busy) return;
  const button = event.target.closest("[data-page-action]");
  if (!button) return;
  const id = button.closest("[data-page-id]").dataset.pageId;
  const index = pdfPages.findIndex(page => page.id === id);
  if (index < 0) return;
  if (button.dataset.pageAction === "remove") pdfPages.splice(index, 1);
  if (button.dataset.pageAction === "left") pdfPages[index].rotation = normalizeRotation(pdfPages[index].rotation - 90);
  if (button.dataset.pageAction === "right") pdfPages[index].rotation = normalizeRotation(pdfPages[index].rotation + 90);
  renderPdfWorkspace();
});

pdfPagesBox.addEventListener("dragstart", event => {
  if (busy) return;
  const card = event.target.closest("[data-page-id]");
  if (!card) return;
  draggedPageId = card.dataset.pageId;
  card.classList.add("dragging");
  event.dataTransfer.effectAllowed = "move";
});

pdfPagesBox.addEventListener("dragover", event => {
  const card = event.target.closest("[data-page-id]");
  if (!card || card.dataset.pageId === draggedPageId) return;
  event.preventDefault();
  pdfPagesBox.querySelectorAll(".drag-target").forEach(item => item.classList.remove("drag-target"));
  card.classList.add("drag-target");
});

pdfPagesBox.addEventListener("drop", event => {
  if (busy) return;
  const card = event.target.closest("[data-page-id]");
  if (!card || !draggedPageId) return;
  event.preventDefault();
  const fromIndex = pdfPages.findIndex(page => page.id === draggedPageId);
  const toIndex = pdfPages.findIndex(page => page.id === card.dataset.pageId);
  pdfPages = moveItem(pdfPages, fromIndex, toIndex);
  draggedPageId = "";
  renderPdfWorkspace();
});

pdfPagesBox.addEventListener("dragend", () => {
  draggedPageId = "";
  pdfPagesBox.querySelectorAll(".dragging,.drag-target").forEach(item => item.classList.remove("dragging", "drag-target"));
});

pdfInput.addEventListener("change", event => void withPdfLock(()=>addPdfFiles(event.target.files)));
pdfDrop.addEventListener("click", () => pdfInput.click());
pdfDrop.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    pdfInput.click();
  }
});
for (const eventName of ["dragenter", "dragover"]) {
  pdfDrop.addEventListener(eventName, event => {
    event.preventDefault();
    pdfDrop.classList.add("dragover");
  });
}
for (const eventName of ["dragleave", "drop"]) {
  pdfDrop.addEventListener(eventName, event => {
    event.preventDefault();
    pdfDrop.classList.remove("dragover");
  });
}
pdfDrop.addEventListener("drop", event => void addPdfFiles(event.dataTransfer.files));
pdfClear.addEventListener("click", () => void withPdfLock(clearPdfs));
pdfIncludeToc.addEventListener("change", renderPdfWorkspace);
pdfNumberNames.addEventListener("click", () => {
  const plan = createDirectoryPlan(pdfPages, [...pdfFiles.values()], false, TOC_ITEMS_PER_PAGE);
  plan.entries.forEach((entry, index) => {
    const file = pdfFiles.get(entry.fileId);
    if (file) file.displayName = numberedPdfTitle(file.displayName || file.name, index, plan.entries.length);
  });
  renderPdfWorkspace();
});
pdfResetNames.addEventListener("click", () => {
  pdfFiles.forEach(file => { file.displayName = pdfTitleFromFilename(file.name); });
  renderPdfWorkspace();
});

function fitCanvasText(context, text, maxWidth) {
  const value = String(text || "未命名材料");
  if (context.measureText(value).width <= maxWidth) return value;
  let end = value.length;
  while (end > 1 && context.measureText(`${value.slice(0, end)}…`).width > maxWidth) end -= 1;
  return `${value.slice(0, end)}…`;
}

function createTocCanvases(plan, materialPageCount) {
  const canvases = [];
  for (let pageIndex = 0; pageIndex < plan.directoryPageCount; pageIndex += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = 1240;
    canvas.height = 1754;
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#20211f";
    context.font = '700 60px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
    context.fillText("推免申请材料目录", 105, 160);
    context.fillStyle = "#70736d";
    context.font = '400 24px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
    context.fillText(`目录 ${plan.directoryPageCount} 页，材料 ${materialPageCount} 页，合计 ${plan.totalPageCount} 页`, 108, 215);
    context.strokeStyle = "#dedfd9";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(108, 260);
    context.lineTo(1132, 260);
    context.stroke();

    const entries = plan.entries.slice(pageIndex * TOC_ITEMS_PER_PAGE, (pageIndex + 1) * TOC_ITEMS_PER_PAGE);
    entries.forEach((entry, index) => {
      const y = 340 + index * 70;
      const sequence = String(pageIndex * TOC_ITEMS_PER_PAGE + index + 1).padStart(2, "0");
      context.fillStyle = "#70736d";
      context.font = '500 24px ui-monospace,"SFMono-Regular",Consolas,monospace';
      context.fillText(sequence, 108, y);
      context.fillStyle = "#20211f";
      context.font = '600 30px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
      context.fillText(fitCanvasText(context, entry.title, 760), 180, y);
      context.fillStyle = "#2366d1";
      context.font = '650 28px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
      context.textAlign = "right";
      context.fillText(`第 ${entry.page} 页`, 1130, y);
      context.textAlign = "left";
    });

    context.fillStyle = "#70736d";
    context.font = '400 21px -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
    context.fillText("OneForm 本地生成", 108, 1660);
    context.textAlign = "right";
    context.fillText(`目录 ${pageIndex + 1} / ${plan.directoryPageCount}`, 1130, 1660);
    context.textAlign = "left";
    canvases.push(canvas);
  }
  return canvases;
}

async function createTocImageBuffers(plan, count) {
  const buffers = [];
  for (const canvas of createTocCanvases(plan, count)) {
    const blob = await canvasBlob(canvas, "image/png");
    buffers.push(await blob.arrayBuffer());
  }
  return buffers;
}

async function rasterizePages(pages) {
  const scans = [];
  for (const [index, entry] of pages.entries()) {
    setExportProgress(5 + 24 * index / pages.length, '正在压缩扫描页 ' + (index+1) + ' / ' + pages.length);
    const doc = pdfFiles.get(entry.fileId).previewDocument;
    const page = await doc.getPage(entry.pageIndex+1);
    const rotation = normalizeRotation(page.rotate + entry.rotation);
    const {width,height} = page.getViewport({scale:1, rotation});
    const viewport = page.getViewport({scale:Math.min(2,2000/Math.max(width,height)),rotation});
    const canvas = document.createElement("canvas");
    try {
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({canvasContext:canvas.getContext("2d",{alpha:false}),viewport}).promise;
      const bytes = await (await canvasBlob(canvas,"image/jpeg",.78)).arrayBuffer();
      scans.push({width,height,bytes});
    } finally {
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  }
  return scans;
}

pdfDownload.addEventListener("click", () => {
  if (busy || !pdfPages.length || rejected.size || !pdfLimit.reportValidity()) return;
  void withPdfLock(exportPdf);
});

async function exportPdf() {
  isExportingPdf = true;
  setExportProgress(1, "正在准备 PDF，请保持页面打开...");
  try {
    // Freeze the complete plan before the first asynchronous file read.
    const pages = pdfPages.map(page => ({ ...page }));
    const directoryPlan = currentDirectoryPlan();
    const outputFilename = safePdfFilename(pdfOutputName.value);
    const compress = pdfCompressOutput.checked;
    const raster = scanOption.checked;
    const activeFileIds = new Set(pages.map(page => page.fileId));
    const sources = [...pdfFiles.values()].filter(file => activeFileIds.has(file.id));
    const files = raster ? [] : await Promise.all(sources.map(async file => ({
      id:file.id, bytes:await file.file.arrayBuffer()
    })));
    const tocImages = await createTocImageBuffers(directoryPlan, pages.length);
    const scans = raster ? await rasterizePages(pages) : undefined;
    const transferables = [...(scans || files).map(file => file.bytes), ...tocImages];
    const bytes = await mergePdfInWorker({
      files, pages, scans, tocImages,
      metadata: { title: outputFilename.replace(/\.pdf$/i, "") },
      compress,
    }, transferables);
    lastBytes = bytes.byteLength;
    checkSize();
    downloadBlob(new Blob([bytes], { type: "application/pdf" }), outputFilename);
    setExportProgress(100, `合并完成，共 ${directoryPlan.totalPageCount} 页${directoryPlan.directoryPageCount ? `，含 ${directoryPlan.directoryPageCount} 页目录` : ""}。`);
  } catch (error) {
    console.error(error);
    pdfProgress.hidden = true;
    setStatus(pdfStatus, "合并失败。请检查文件是否加密，并尝试减少文件数量。", true);
  } finally {
    isExportingPdf = false;
  }
}

window.addEventListener("pagehide", event => {
  if (event.persisted) return;
  URL.revokeObjectURL(workerUrl);
  URL.revokeObjectURL(mergeWorkerUrl);
});

const photoInput = document.querySelector("#photo-input");
const photoPreview = document.querySelector("#photo-preview");
const photoEmpty = document.querySelector("#photo-empty");
const photoInfo = document.querySelector("#photo-info");
const photoStatus = document.querySelector("#photo-status");
const photoPreset = document.querySelector("#photo-preset");
const photoWidth = document.querySelector("#photo-width");
const photoHeight = document.querySelector("#photo-height");
const photoZoom = document.querySelector("#photo-zoom");
const photoPanX = document.querySelector("#photo-pan-x");
const photoPanY = document.querySelector("#photo-pan-y");
const photoFormat = document.querySelector("#photo-format");
const photoSize = document.querySelector("#photo-size");
const photoDownload = document.querySelector("#photo-download");
const zoomValue = document.querySelector("#zoom-value");
const picaResize = pica();

let photoBitmap = null;
let rotatedPhoto = null;
let photoRotation = 0;
let photoName = "证件照";

let loadingPhoto = false;
let exportingPhoto = false;
function outputDimensions() {
  const width = photoWidth.valueAsNumber;
  const height = photoHeight.valueAsNumber;
  if (![width,height].every(n=>Number.isInteger(n)&&n>=32&&n<=6000)) return null;
  return { width, height };
}

function updatePhotoButton() {
  photoDownload.disabled = !rotatedPhoto || loadingPhoto || exportingPhoto || !outputDimensions();
}

function rebuildRotatedPhoto() {
  if (!photoBitmap) return;
  const sideways = photoRotation % 180 !== 0;
  const canvas = document.createElement("canvas");
  canvas.width = sideways ? photoBitmap.height : photoBitmap.width;
  canvas.height = sideways ? photoBitmap.width : photoBitmap.height;
  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(photoRotation * Math.PI / 180);
  context.drawImage(photoBitmap, -photoBitmap.width / 2, -photoBitmap.height / 2);
  rotatedPhoto = canvas;
  renderPhotoPreview();
}

function currentCrop() {
  const { width, height } = outputDimensions();
  return cropRect(rotatedPhoto.width, rotatedPhoto.height, width, height, Number(photoZoom.value) / 100, photoPanX.value, photoPanY.value);
}

function renderPhotoPreview() {
  if (!rotatedPhoto) return;
  const dimensions = outputDimensions();
  updatePhotoButton();
  if (!dimensions) {
    photoInfo.textContent = "宽度和高度请填写 32 到 6000 之间的整数。";
    return;
  }
  const { width, height } = dimensions;
  const ratio = width / height;
  if (ratio >= 1) {
    photoPreview.width = 900;
    photoPreview.height = Math.round(900 / ratio);
  } else {
    photoPreview.height = 900;
    photoPreview.width = Math.round(900 * ratio);
  }
  const crop = currentCrop();
  const context = photoPreview.getContext("2d", { alpha: false });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(rotatedPhoto, crop.x, crop.y, crop.width, crop.height, 0, 0, photoPreview.width, photoPreview.height);
  const upscale = crop.width < width || crop.height < height;
  photoInfo.textContent = `${photoName} · 原图 ${rotatedPhoto.width} × ${rotatedPhoto.height} px · 输出 ${width} × ${height} px${upscale ? " · 将等比例放大" : ""}`;
}

async function loadPhoto(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    photoInput.value = "";
    setStatus(photoStatus, "请选择 JPG、PNG 或 WebP 图片。", true);
    return;
  }
  if (loadingPhoto || exportingPhoto) return;
  loadingPhoto = true;
  photoInput.disabled = true;
  updatePhotoButton();
  setStatus(photoStatus, "正在读取照片...");
  try {
    const next = await createImageBitmap(file, { imageOrientation: "from-image" });
    photoBitmap?.close();
    photoBitmap = next;
    photoRotation = 0;
    photoName = file.name.replace(/\.[^.]+$/, "") || "证件照";
    photoZoom.value = "100";
    photoPanX.value = "0";
    photoPanY.value = "0";
    zoomValue.value = "100%";
    rebuildRotatedPhoto();
    photoPreview.style.display = "block";
    photoEmpty.hidden = true;

    setStatus(photoStatus, "照片已加载。调整预览后下载即可。");
  } catch (error) {
    console.error(error);
    setStatus(photoStatus, rotatedPhoto ? "照片无法读取。仍保留上一张照片。" : "照片无法读取，请换一张图片重试。", true);
  } finally {
    loadingPhoto = false;
    photoInput.disabled = false;
    updatePhotoButton();
    photoInput.value = "";
  }
}

photoInput.addEventListener("change", event => void loadPhoto(event.target.files[0]));
photoPreset.addEventListener("change", () => {
  if (photoPreset.value !== "custom") {
    const [width, height] = photoPreset.value.split("x");
    photoWidth.value = width;
    photoHeight.value = height;
  }
  photoWidth.disabled = photoPreset.value !== "custom";
  photoHeight.disabled = photoPreset.value !== "custom";
  renderPhotoPreview();
});
photoWidth.disabled = true;
photoHeight.disabled = true;
for (const input of [photoWidth, photoHeight, photoPanX, photoPanY]) input.addEventListener("input", renderPhotoPreview);
photoZoom.addEventListener("input", () => {
  zoomValue.value = `${photoZoom.value}%`;
  renderPhotoPreview();
});
document.querySelector("#photo-left").addEventListener("click", () => {
  photoRotation = normalizeRotation(photoRotation - 90);
  rebuildRotatedPhoto();
});
document.querySelector("#photo-right").addEventListener("click", () => {
  photoRotation = normalizeRotation(photoRotation + 90);
  rebuildRotatedPhoto();
});
photoFormat.addEventListener("change", () => {
  photoSize.disabled = photoFormat.value === "png";
});

function canvasBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("图片编码失败")), type, quality));
}

async function compressedJpeg(canvas, targetBytes) {
  if (!targetBytes) return canvasBlob(canvas, "image/jpeg", .92);
  let low = .32;
  let high = .95;
  let best = await canvasBlob(canvas, "image/jpeg", low);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const quality = (low + high) / 2;
    const candidate = await canvasBlob(canvas, "image/jpeg", quality);
    if (candidate.size <= targetBytes) {
      best = candidate;
      low = quality;
    } else {
      high = quality;
    }
  }
  return best;
}

photoDownload.addEventListener("click", async () => {
  if (photoDownload.disabled || !outputDimensions() || !photoSize.reportValidity()) return;
  exportingPhoto = true;
  photoInput.disabled = true;
  updatePhotoButton();
  setStatus(photoStatus, "正在裁剪和调整尺寸...");
  try {
    const { width, height } = outputDimensions();
    const crop = currentCrop();
    const isPng = photoFormat.value === "png";
    const targetBytes = isPng ? 0 : Math.max(0, Number(photoSize.value) || 0) * 1024;
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = Math.max(1, Math.round(crop.width));
    cropCanvas.height = Math.max(1, Math.round(crop.height));
    cropCanvas.getContext("2d", { alpha: false }).drawImage(
      rotatedPhoto, crop.x, crop.y, crop.width, crop.height, 0, 0, cropCanvas.width, cropCanvas.height
    );
    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = width;
    outputCanvas.height = height;
    await picaResize.resize(cropCanvas, outputCanvas, {
      quality: 3, alpha: false, unsharpAmount: 80, unsharpRadius: .6, unsharpThreshold: 2
    });
    const blob = isPng
      ? await canvasBlob(outputCanvas, "image/png")
      : await compressedJpeg(outputCanvas, targetBytes);
    const extension = isPng ? "png" : "jpg";
    downloadBlob(blob, `${photoName}-${width}x${height}.${extension}`);
    const targetMissed = targetBytes && blob.size > targetBytes;
    setStatus(photoStatus, `处理完成，实际大小 ${formatBytes(blob.size)}。${targetMissed ? "原图内容复杂，已使用最低建议质量但仍高于目标大小。" : ""}`, targetMissed);
  } catch (error) {
    console.error(error);
    setStatus(photoStatus, "处理失败。图片尺寸可能过大，请缩小输出尺寸后重试。", true);
  } finally {
    exportingPhoto = false;
    photoInput.disabled = false;
    updatePhotoButton();
  }
});

renderPdfWorkspace();
