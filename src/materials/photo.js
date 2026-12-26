import pica from "pica";
import {cropRect,formatBytes,normalizeRotation} from "../material-core.mjs";
import {setStatus,downloadBlob,canvasBlob} from "../shared/material-ui.js";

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
