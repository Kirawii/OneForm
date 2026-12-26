import {normalizeRotation} from "../material-core.mjs";

export function createThumbnails(pdfPagesBox, pdfFiles) {
  let pageIndexById = new Map();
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

  return function renderPdfThumbnails(pdfPages) {
    pageIndexById = new Map(pdfPages.map(page=>[page.id,page]));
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
  };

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

}
