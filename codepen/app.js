const uploadInput = document.getElementById("image-upload");
      const widthControl = document.getElementById("width-control");
      const widthValue = document.getElementById("width-value");
      const paletteControl = document.getElementById("palette-control");
      const ditherControl = document.getElementById("dither-control");
      const downloadButton = document.getElementById("download-button");
      const originalWrap = document.getElementById("original-wrap");
      const pixelatedWrap = document.getElementById("pixelated-wrap");

      let sourceImage = null;
      let sourceUrl = null;
      let outputCanvas = null;
      let renderTimer = null;

      uploadInput.addEventListener("change", () => {
        const file = uploadInput.files[0];
        if (!file || !file.type.startsWith("image/")) return;

        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        sourceUrl = URL.createObjectURL(file);

        const image = new Image();
        image.onload = () => {
          sourceImage = image;

          const preview = image.cloneNode();
          preview.alt = "Uploaded original";
          originalWrap.replaceChildren(preview);
          renderPixelArt();
        };
        image.onerror = () => {
          sourceImage = null;
          downloadButton.disabled = true;
          originalWrap.innerHTML =
            '<span class="empty-state">Unable to load this image</span>';
          pixelatedWrap.innerHTML =
            '<span class="empty-state">The result will appear here</span>';
        };
        image.src = sourceUrl;
      });

      [widthControl, paletteControl, ditherControl].forEach((control) => {
        control.addEventListener(
          control.type === "checkbox" ? "change" : "input",
          scheduleRender,
        );
      });

      widthControl.addEventListener("input", () => {
        widthValue.textContent = `${widthControl.value} px`;
      });

      downloadButton.addEventListener("click", () => {
        if (!outputCanvas) return;
        const link = document.createElement("a");
        link.download = "pixel-art.png";
        link.href = outputCanvas.toDataURL("image/png");
        link.click();
      });

      function scheduleRender() {
        if (!sourceImage) return;
        clearTimeout(renderTimer);
        renderTimer = setTimeout(renderPixelArt, 70);
      }

      function findNearestColor(r, g, b, palette) {
        let nearest = palette[0];
        let nearestDistance = Infinity;

        for (const color of palette) {
          const dr = r - color[0];
          const dg = g - color[1];
          const db = b - color[2];
          const distance = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
          if (distance < nearestDistance) {
            nearestDistance = distance;
            nearest = color;
          }
        }
        return nearest;
      }

      function buildPalette(pixels, maxColors) {
        if (!pixels.length) return [[0, 0, 0]];

        let buckets = [pixels];

        while (buckets.length < maxColors) {
          let bestBucket = -1;
          let bestRange = -1;
          let splitChannel = 0;

          for (let i = 0; i < buckets.length; i++) {
            const bucket = buckets[i];
            if (bucket.length < 2) continue;

            for (let channel = 0; channel < 3; channel++) {
              let min = 255;
              let max = 0;
              for (const pixel of bucket) {
                min = Math.min(min, pixel[channel]);
                max = Math.max(max, pixel[channel]);
              }

              const range = max - min;
              if (range > bestRange) {
                bestRange = range;
                bestBucket = i;
                splitChannel = channel;
              }
            }
          }

          if (bestBucket === -1 || bestRange === 0) break;

          const target = buckets[bestBucket];
          target.sort((a, b) => a[splitChannel] - b[splitChannel]);
          const middle = Math.floor(target.length / 2);
          const left = target.slice(0, middle);
          const right = target.slice(middle);
          if (!left.length || !right.length) break;

          buckets.splice(bestBucket, 1, left, right);
        }

        return buckets.map((bucket) => {
          const sums = [0, 0, 0];
          for (const pixel of bucket) {
            sums[0] += pixel[0];
            sums[1] += pixel[1];
            sums[2] += pixel[2];
          }
          return sums.map((sum) => Math.round(sum / bucket.length));
        });
      }

      function renderPixelArt() {
        if (!sourceImage) return;

        const targetWidth = Number(widthControl.value);
        const maxColors = Number(paletteControl.value);
        const useDither = ditherControl.checked;
        const aspect =
          sourceImage.naturalHeight / sourceImage.naturalWidth || 1;
        const width = Math.max(1, targetWidth);
        const height = Math.max(1, Math.round(width * aspect));

        const pixelCanvas = document.createElement("canvas");
        pixelCanvas.width = width;
        pixelCanvas.height = height;

        const context = pixelCanvas.getContext("2d", {
          willReadFrequently: true,
        });
        context.clearRect(0, 0, width, height);
        context.imageSmoothingEnabled = false;
        context.drawImage(sourceImage, 0, 0, width, height);

        const imageData = context.getImageData(0, 0, width, height);
        const data = imageData.data;
        const opaquePixels = [];
        const buffer = new Float32Array(data.length);

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] >= 128) {
            buffer[i] = data[i];
            buffer[i + 1] = data[i + 1];
            buffer[i + 2] = data[i + 2];
            buffer[i + 3] = 255;
            opaquePixels.push([data[i], data[i + 1], data[i + 2]]);
          } else {
            buffer[i + 3] = 0;
          }
        }

        const palette = buildPalette(opaquePixels, maxColors);

        const addError = (x, y, redError, greenError, blueError, weight) => {
          if (x < 0 || x >= width || y < 0 || y >= height) return;
          const index = (y * width + x) * 4;
          if (buffer[index + 3] === 0) return;
          buffer[index] = Math.max(
            0,
            Math.min(255, buffer[index] + redError * weight),
          );
          buffer[index + 1] = Math.max(
            0,
            Math.min(255, buffer[index + 1] + greenError * weight),
          );
          buffer[index + 2] = Math.max(
            0,
            Math.min(255, buffer[index + 2] + blueError * weight),
          );
        };

        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const index = (y * width + x) * 4;
            if (buffer[index + 3] === 0) {
              data[index] = 0;
              data[index + 1] = 0;
              data[index + 2] = 0;
              data[index + 3] = 0;
              continue;
            }

            const oldRed = buffer[index];
            const oldGreen = buffer[index + 1];
            const oldBlue = buffer[index + 2];
            const [newRed, newGreen, newBlue] = findNearestColor(
              oldRed,
              oldGreen,
              oldBlue,
              palette,
            );

            data[index] = newRed;
            data[index + 1] = newGreen;
            data[index + 2] = newBlue;
            data[index + 3] = 255;

            if (useDither) {
              const redError = oldRed - newRed;
              const greenError = oldGreen - newGreen;
              const blueError = oldBlue - newBlue;
              addError(x + 1, y, redError, greenError, blueError, 7 / 16);
              addError(x - 1, y + 1, redError, greenError, blueError, 3 / 16);
              addError(x, y + 1, redError, greenError, blueError, 5 / 16);
              addError(x + 1, y + 1, redError, greenError, blueError, 1 / 16);
            }
          }
        }

        context.putImageData(imageData, 0, 0);

        const originalPreview = originalWrap.querySelector("img");
        const previewBounds = originalPreview.getBoundingClientRect();
        outputCanvas = document.createElement("canvas");
        outputCanvas.width = sourceImage.naturalWidth;
        outputCanvas.height = sourceImage.naturalHeight;
        outputCanvas.style.width = `${previewBounds.width}px`;
        outputCanvas.style.height = `${previewBounds.height}px`;
        const outputContext = outputCanvas.getContext("2d");
        outputContext.imageSmoothingEnabled = false;
        outputContext.drawImage(
          pixelCanvas,
          0,
          0,
          outputCanvas.width,
          outputCanvas.height,
        );

        pixelatedWrap.replaceChildren(outputCanvas);
        downloadButton.disabled = false;
      }

      window.addEventListener("beforeunload", () => {
        if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      });
