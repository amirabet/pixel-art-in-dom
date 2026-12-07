# Pixel Art in the DOM

Turn images into pixel art directly in the browser with the Canvas API. No build
step or server-side image processing is required.

## Demos

- [GitHub Pages demo](https://amirabet.github.io/pixel-art-in-dom/)
- [CodePen editor](https://codepen.io/editor/amirabet/pen/01a2519b-35a9-761c-b1ef-8122bffe1670)

## How the pixelation works

1. The source image is drawn to a small temporary canvas at the configured
   pixel width, preserving its aspect ratio. Fewer pixels in this canvas create
   chunkier pixel art.
2. Opaque pixels are grouped into a limited color palette by repeatedly
   splitting color ranges. Each pixel is mapped to its nearest palette color.
3. Optional Floyd–Steinberg dithering distributes the quantization error to
   neighboring pixels, which can make gradients appear smoother with a limited
   palette.
4. Pixels below the configured alpha threshold remain transparent. The result
   is displayed with pixelated rendering so the edges stay crisp when enlarged,
   and can be exported as a PNG.

## Using the demos

- `index.html` shows example images. Each card has independent controls for
  pixel width, palette size, and dithering. The settings are initialized from
  that image's `data-pixel-*` attributes.
- `app.html` lets you upload an image and adjust those settings before
  downloading the result.

Palette options are 16, 32, 64, 128, and 256 colors. The pixel width controls
the processing resolution; the displayed and downloaded result retains the
source image's dimensions.

## License

This project is released under the [MIT License](./LICENSE).
