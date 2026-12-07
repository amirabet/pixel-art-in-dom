/**
 * pixel-art.js
 * Convierte cualquier imagen con la clase indicada (por defecto .pixel-art)
 * a una versión reducida cuantizada (hasta 256 colores) con soporte de
 * dithering Floyd-Steinberg y transparencia, preservando la fuente original
 * para permitir cambios en caliente mediante atributos data-pixel-*.
 */

(function (global) {
  "use strict";

  const PIXEL_ATTRS = [
    "data-pixel-width",
    "data-pixel-colors",
    "data-pixel-dither",
    "data-pixel-alpha",
    "data-pixel-smooth"
  ];

  function parseBoolAttr(val, fallback) {
    if (val === undefined || val === null || val === "") return fallback;
    const normalized = String(val).trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
    return fallback;
  }

  function parseIntAttr(val, fallback, min, max) {
    if (val === undefined || val === null || val === "") return fallback;
    const parsed = parseInt(val, 10);
    if (Number.isNaN(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
  }

  function getImagePixelConfig(img, defaults = {}) {
    const d = img.dataset;
    return {
      targetWidth: parseIntAttr(d.pixelWidth, defaults.targetWidth ?? 96, 8, 512),
      maxColors: parseIntAttr(d.pixelColors, defaults.maxColors ?? 256, 2, 256),
      useDither: parseBoolAttr(d.pixelDither, defaults.useDither ?? true),
      alphaThreshold: parseIntAttr(d.pixelAlpha, defaults.alphaThreshold ?? 128, 0, 255),
      smoothDownscale: parseBoolAttr(d.pixelSmooth, defaults.smoothDownscale ?? false),
      keepDisplaySize: defaults.keepDisplaySize ?? true
    };
  }

  function findNearestColor(r, g, b, palette) {
    let bestIdx = 0;
    let bestDist = Infinity;

    for (let i = 0; i < palette.length; i++) {
      const [pr, pg, pb] = palette[i];
      const dr = (r - pr) * 0.3;
      const dg = (g - pg) * 0.59;
      const db = (b - pb) * 0.11;
      const dist = dr * dr + dg * dg + db * db;

      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        if (dist === 0) break;
      }
    }
    return palette[bestIdx];
  }

  function buildPalette(opaquePixels, maxColors = 256) {
    if (opaquePixels.length === 0) return [[0, 0, 0]];

    let buckets = [opaquePixels];

    while (buckets.length < maxColors) {
      let bestBucketIdx = -1;
      let maxRange = -1;
      let splitChannel = 0;

      for (let i = 0; i < buckets.length; i++) {
        const b = buckets[i];
        if (b.length <= 1) continue;

        for (let c = 0; c < 3; c++) {
          let min = 255;
          let max = 0;
          for (let j = 0; j < b.length; j++) {
            const v = b[j][c];
            if (v < min) min = v;
            if (v > max) max = v;
          }
          const range = max - min;
          if (range > maxRange) {
            maxRange = range;
            bestBucketIdx = i;
            splitChannel = c;
          }
        }
      }

      if (bestBucketIdx === -1 || maxRange === 0) break;

      const target = buckets[bestBucketIdx];
      target.sort((a, b) => a[splitChannel] - b[splitChannel]);
      const mid = Math.floor(target.length / 2);

      const left = target.slice(0, mid);
      const right = target.slice(mid);
      if (!left.length || !right.length) break;

      buckets.splice(bestBucketIdx, 1, left, right);
    }

    return buckets.map((bucket) => {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const px of bucket) {
        r += px[0];
        g += px[1];
        b += px[2];
      }
      const n = bucket.length;
      return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
    });
  }

  function pixelateSourceImage(sourceImg, config) {
    const {
      targetWidth,
      maxColors,
      useDither,
      alphaThreshold,
      smoothDownscale
    } = config;

    const aspect = (sourceImg.naturalHeight || sourceImg.height) / (sourceImg.naturalWidth || sourceImg.width) || 1;
    const width = Math.max(1, Math.round(targetWidth));
    const height = Math.max(1, Math.round(width * aspect));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = smoothDownscale;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(sourceImg, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    const opaquePixels = [];
    const buf = new Float32Array(data.length);

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a >= alphaThreshold) {
        buf[i] = data[i];
        buf[i + 1] = data[i + 1];
        buf[i + 2] = data[i + 2];
        buf[i + 3] = 255;
        opaquePixels.push([data[i], data[i + 1], data[i + 2]]);
      } else {
        buf[i + 3] = 0;
      }
    }

    const palette = buildPalette(opaquePixels, maxColors);

    const addError = (x, y, rErr, gErr, bErr, weight) => {
      if (x < 0 || x >= width || y < 0 || y >= height) return;
      const idx = (y * width + x) * 4;
      if (buf[idx + 3] === 0) return;
      buf[idx] = Math.max(0, Math.min(255, buf[idx] + rErr * weight));
      buf[idx + 1] = Math.max(0, Math.min(255, buf[idx + 1] + gErr * weight));
      buf[idx + 2] = Math.max(0, Math.min(255, buf[idx + 2] + bErr * weight));
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (buf[idx + 3] === 0) {
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 0;
          continue;
        }

        const oldR = buf[idx];
        const oldG = buf[idx + 1];
        const oldB = buf[idx + 2];

        const [newR, newG, newB] = findNearestColor(oldR, oldG, oldB, palette);

        data[idx] = newR;
        data[idx + 1] = newG;
        data[idx + 2] = newB;
        data[idx + 3] = 255;

        if (useDither) {
          const errR = oldR - newR;
          const errG = oldG - newG;
          const errB = oldB - newB;

          addError(x + 1, y, errR, errG, errB, 7 / 16);
          addError(x - 1, y + 1, errR, errG, errB, 3 / 16);
          addError(x, y + 1, errR, errG, errB, 5 / 16);
          addError(x + 1, y + 1, errR, errG, errB, 1 / 16);
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  }

  function loadImageWithCors(src) {
    return new Promise((resolve, reject) => {
      const loader = new Image();
      loader.crossOrigin = "anonymous";
      loader.onload = () => resolve(loader);
      loader.onerror = (err) => reject(err);
      loader.src = src;
    });
  }

  async function applyPixelFilterToElement(img, defaults = {}) {
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.pixelUpdating === "true") return;

    // Guardar la fuente original la primera vez para permitir cambios en caliente sin degradación
    if (!img.dataset.originalSrc && img.src && !img.src.startsWith("data:image/png")) {
      img.dataset.originalSrc = img.src;
    }

    const originalSrc = img.dataset.originalSrc || img.src;
    if (!originalSrc) return;

    const config = getImagePixelConfig(img, defaults);
    const configKey = JSON.stringify({ originalSrc, ...config });
    if (img.dataset.pixelConfigKey === configKey) return;

    img.dataset.pixelUpdating = "true";

    try {
      const sourceImg = await loadImageWithCors(originalSrc);
      const prevWidth = img.clientWidth || img.width;
      const prevHeight = img.clientHeight || img.height;

      const dataUrl = pixelateSourceImage(sourceImg, config);
      img.dataset.pixelConfigKey = configKey;
      img.src = dataUrl;

      if (config.keepDisplaySize && prevWidth) {
        img.style.width = `${prevWidth}px`;
        if (prevHeight) img.style.height = `${prevHeight}px`;
      }
    } catch (error) {
      console.warn("[PixelArt] No se pudo procesar la imagen (posible bloqueo CORS):", originalSrc, error);
    } finally {
      delete img.dataset.pixelUpdating;
    }
  }

  function initPixelArtClass(className = "pixel-art", defaults = {}) {
    const selector = `.${className}`;

    document.querySelectorAll(selector).forEach((img) => {
      applyPixelFilterToElement(img, defaults);
    });

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          mutation.addedNodes.forEach((node) => {
            if (!(node instanceof HTMLElement)) return;
            if (node.matches?.(selector)) {
              applyPixelFilterToElement(node, defaults);
            }
            node.querySelectorAll?.(selector).forEach((img) => {
              applyPixelFilterToElement(img, defaults);
            });
          });
        } else if (mutation.type === "attributes") {
          const target = mutation.target;
          if (!(target instanceof HTMLImageElement) || !target.matches(selector)) continue;
          if (target.dataset.pixelUpdating === "true") continue;

          if (mutation.attributeName === "src") {
            // Si el código externo asignó una nueva URL real, actualizar originalSrc
            if (target.src && !target.src.startsWith("data:image/png")) {
              target.dataset.originalSrc = target.src;
              delete target.dataset.pixelConfigKey;
              applyPixelFilterToElement(target, defaults);
            }
          } else if (PIXEL_ATTRS.includes(mutation.attributeName)) {
            applyPixelFilterToElement(target, defaults);
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", ...PIXEL_ATTRS]
    });

    return {
      observer,
      refreshAll() {
        document.querySelectorAll(selector).forEach((img) => {
          delete img.dataset.pixelConfigKey;
          applyPixelFilterToElement(img, defaults);
        });
      }
    };
  }

  global.PixelArt = {
    init: initPixelArtClass,
    applyToElement: applyPixelFilterToElement
  };
})(window);
