// Canvas ImageData uses encoded sRGB. Decode its byte values once for adjustment.
const linear = Float64Array.from({ length: 256 }, (_, value) => {
  const encoded = value / 255;
  return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
});
const contrastPivot = Math.cbrt(linear[128]!);

// Interpolate the smooth encoding curve instead of evaluating three powers per
// pixel. This 32KB table keeps conversion error well below one output byte.
const encoded = Float64Array.from({ length: 4097 }, (_, index) => {
  const value = index / 4096;
  return 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
});

/** @internal The preview shader uses the same transfer tables as the CPU reference. */
export function adjustmentTables(): { linear: Float32Array; encoded: Float32Array; contrastPivot: number } {
  return { linear: Float32Array.from(linear), encoded: Float32Array.from(encoded), contrastPivot };
}

function encode(value: number): number {
  // The curves already keep RGB in range; protect table bounds from round-off.
  if (value <= 0) return 0;
  if (value >= 1) return 255;
  const position = value * 4096;
  const index = Math.floor(position);
  return encoded[index]! + (encoded[index + 1]! - encoded[index]!) * (position - index);
}

// Oklab conversion from Björn Ottosson's public-domain reference:
// https://bottosson.github.io/posts/oklab/#converting-from-linear-srgb-to-oklab
function fromOklab(lightness: number, a: number, b: number, rgb: Float64Array): void {
  const lRoot = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const mRoot = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const sRoot = lightness - 0.0894841775 * a - 1.2914855480 * b;
  const l = lRoot * lRoot * lRoot;
  const m = mRoot * mRoot * mRoot;
  const s = sRoot * sRoot * sRoot;
  rgb[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  rgb[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  rgb[2] = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
}

function fitReducedChroma(lightness: number, rgb: Float64Array): void {
  const minimum = Math.min(rgb[0]!, rgb[1]!, rgb[2]!);
  const maximum = Math.max(rgb[0]!, rgb[1]!, rgb[2]!);
  if (minimum >= 0 && maximum <= 1) return;
  // The sRGB gamut has a small concavity near deep blue: even reducing Oklab
  // chroma can leave it. Blend toward the same-lightness neutral in linear RGB,
  // accepting a slight perceptual shift instead of clipping channels or jumping
  // across the concavity to a much less colorful Oklab value.
  const gray = lightness * lightness * lightness;
  const scale = Math.min(1, minimum < 0 ? gray / (gray - minimum) : 1,
    maximum > 1 ? (1 - gray) / (maximum - gray) : 1);
  rgb[0] = gray + (rgb[0]! - gray) * scale;
  rgb[1] = gray + (rgb[1]! - gray) * scale;
  rgb[2] = gray + (rgb[2]! - gray) * scale;
}

// Along a fixed Oklab hue/lightness, each linear RGB channel is a cubic in
// added chroma t: v(t) = v + d1*t + d2*t² + d3*t³. For 0 <= t <= 1, the sums
// of positive/negative coefficients bound its rise/fall. Use that bound to
// compress the boost smoothly, without an iterative gamut search or RGB clipping.
function channelPressure(value: number, first: number, second: number, third: number): number {
  const sum = first + second + third;
  const magnitude = Math.abs(first) + Math.abs(second) + Math.abs(third);
  // Permit only matrix round-off (less than 0.001 encoded byte near black).
  const epsilon = 1e-7;
  return Math.max((magnitude + sum) / (2 * (1 - value + epsilon)),
    (magnitude - sum) / (2 * (value + epsilon)));
}

function boostChroma(lightness: number, a: number, b: number, amount: number, rgb: Float64Array): void {
  const kl = 0.3963377774 * a + 0.2158037573 * b;
  const km = -0.1055613458 * a - 0.0638541728 * b;
  const ks = -0.0894841775 * a - 1.2914855480 * b;
  const l = lightness + kl; const m = lightness + km; const s = lightness + ks;
  const l1 = 3 * l * l * kl; const m1 = 3 * m * m * km; const s1 = 3 * s * s * ks;
  const l2 = 3 * l * kl * kl; const m2 = 3 * m * km * km; const s2 = 3 * s * ks * ks;
  const l3 = kl * kl * kl; const m3 = km * km * km; const s3 = ks * ks * ks;
  const r1 = 4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1;
  const g1 = -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1;
  const b1 = -0.0041960863 * l1 - 0.7034186147 * m1 + 1.7076147010 * s1;
  const r2 = 4.0767416621 * l2 - 3.3077115913 * m2 + 0.2309699292 * s2;
  const g2 = -1.2684380046 * l2 + 2.6097574011 * m2 - 0.3413193965 * s2;
  const b2 = -0.0041960863 * l2 - 0.7034186147 * m2 + 1.7076147010 * s2;
  const r3 = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g3 = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const b3 = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3;
  const pressure = Math.max(channelPressure(rgb[0]!, r1, r2, r3),
    channelPressure(rgb[1]!, g1, g2, g3), channelPressure(rgb[2]!, b1, b2, b3));
  const t = amount / (1 + pressure);
  rgb[0] = rgb[0]! + t * (r1 + t * (r2 + t * r3));
  rgb[1] = rgb[1]! + t * (g1 + t * (g2 + t * g3));
  rgb[2] = rgb[2]! + t * (b1 + t * (b2 + t * b3));
}

/** @internal Adjusts source pixels in place; alpha is untouched and RGB is quantized only on write. */
export function applyAdjustments(data: Uint8ClampedArray, brightness: number, contrast: number, saturation: number, exposure: number): void {
  if (brightness === 1 && contrast === 1 && saturation === 1 && exposure === 0) return;
  const exposureGain = 2 ** exposure;
  // A rational shoulder joins the linear response with matching slope at 0.75.
  // Its strength tends to zero at neutral, and maps exposed source white to 1.
  // Negative stops remain an exact light multiplier, including source white.
  const knee = 0.75;
  const shoulder = exposure > 0 ? (exposureGain - 1) / ((1 - knee) * (exposureGain - knee)) : 0;
  // Limit the curve's strength: gray ramps remain monotonic even at either end.
  // The document's neutral value is still 1; 0 no longer means zero light.
  const strength = 0.75 * (brightness - 1);
  // At this strength the lightness curve stays strictly increasing on [0, 1].
  const contrastStrength = 1.25 * (contrast - 1);
  const rgb = new Float64Array(3);
  for (let offset = 0; offset < data.length; offset += 4) {
    let red = linear[data[offset]!]!;
    let green = linear[data[offset + 1]!]!;
    let blue = linear[data[offset + 2]!]!;
    if (exposure !== 0) {
      let gain = exposureGain;
      const peak = Math.max(red, green, blue) * gain;
      if (shoulder > 0 && peak > knee) {
        const excess = peak - knee;
        gain *= (knee + excess / (1 + shoulder * excess)) / peak;
      }
      // One gain retains channel proportions; individual channels never clip.
      red *= gain;
      green *= gain;
      blue *= gain;
    }
    if (strength !== 0) {
      const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      // Darken by luminance; brighten by available channel headroom. One shared
      // gain preserves linear RGB ratios, with no channel clipping or flat cap.
      const anchor = strength < 0 ? luminance : Math.max(red, green, blue);
      const gain = 1 + strength * (1 - anchor);
      red *= gain;
      green *= gain;
      blue *= gain;
    }
    if (contrastStrength !== 0) {
      // Apply one tonal gain to linear RGB: contrast changes luminance without
      // altering channel proportions. Roll highlights into available headroom.
      const lightness = Math.cbrt(0.2126 * red + 0.7152 * green + 0.0722 * blue);
      const ratio = 1 + contrastStrength * (1 - lightness) * (lightness - contrastPivot);
      let gain = ratio * ratio * ratio;
      if (gain > 1) gain /= 1 + (gain - 1) * Math.max(red, green, blue);
      red *= gain;
      green *= gain;
      blue *= gain;
    }
    if (saturation !== 1 && !(red === green && green === blue)) {
      const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
      const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
      const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
      const lightness = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
      if (saturation === 0) {
        red = green = blue = lightness * lightness * lightness;
      } else {
        const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        const b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
        if (saturation > 1) {
          rgb[0] = red; rgb[1] = green; rgb[2] = blue;
          boostChroma(lightness, a, b, saturation - 1, rgb);
        } else {
          fromOklab(lightness, a * saturation, b * saturation, rgb);
          fitReducedChroma(lightness, rgb);
        }
        red = rgb[0]!;
        green = rgb[1]!;
        blue = rgb[2]!;
      }
    }
    data[offset] = encode(red);
    data[offset + 1] = encode(green);
    data[offset + 2] = encode(blue);
  }
}
