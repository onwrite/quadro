// Canvas ImageData uses encoded sRGB. Decode its byte values once for brightness.
const linear = Float64Array.from({ length: 256 }, (_, value) => {
  const encoded = value / 255;
  return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
});

// Interpolate the smooth encoding curve instead of evaluating three powers per
// pixel. This 32KB table keeps conversion error well below one output byte.
const encoded = Float64Array.from({ length: 4097 }, (_, index) => {
  const value = index / 4096;
  return 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
});

function encode(value: number): number {
  const position = value * 4096;
  const index = Math.floor(position);
  if (index === 4096) return 255;
  return encoded[index]! + (encoded[index + 1]! - encoded[index]!) * (position - index);
}

/** @internal Adjusts source pixels in place; alpha is untouched and RGB is quantized only on write. */
export function applyAdjustments(data: Uint8ClampedArray, brightness: number, contrast: number, saturation: number): void {
  // Limit the curve's strength: gray ramps remain monotonic even at either end.
  // The document's neutral value is still 1; 0 no longer means zero light.
  const strength = 0.75 * (brightness - 1);
  for (let offset = 0; offset < data.length; offset += 4) {
    let red = data[offset]!;
    let green = data[offset + 1]!;
    let blue = data[offset + 2]!;
    if (strength !== 0) {
      const r = linear[red]!;
      const g = linear[green]!;
      const b = linear[blue]!;
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // Darken by luminance; brighten by available channel headroom. One shared
      // gain preserves linear RGB ratios, with no channel clipping or flat cap.
      const anchor = strength < 0 ? luminance : Math.max(r, g, b);
      const gain = 1 + strength * (1 - anchor);
      red = encode(r * gain);
      green = encode(g * gain);
      blue = encode(b * gain);
    }
    if (contrast !== 1) {
      red = 128 + (red - 128) * contrast;
      green = 128 + (green - 128) * contrast;
      blue = 128 + (blue - 128) * contrast;
    }
    if (saturation !== 1) {
      const gray = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      red = gray + (red - gray) * saturation;
      green = gray + (green - gray) * saturation;
      blue = gray + (blue - gray) * saturation;
    }
    data[offset] = red;
    data[offset + 1] = green;
    data[offset + 2] = blue;
  }
}
