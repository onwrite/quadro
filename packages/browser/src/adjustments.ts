import type { AffineMatrix, ImageAdjustments, ImageFilter, ImageFilterName } from '@onwrite/quadro-core';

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

// An 8 × 8 ordered-dither (Bayer) matrix. Adding its offset before rounding turns a smooth
// tone that falls between two byte levels into a fine, fixed mix of both instead of a flat
// band. Offsets stay below half a level, so exact values, black and white included, never change.
const bayer = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];
const dither = Float64Array.from(bayer, rank => (rank + 0.5) / 64 - 0.5);

/** @internal The preview shader uses the same transfer and dither tables as the CPU reference. */
export function adjustmentTables(): { linear: Float32Array; encoded: Float32Array; contrastPivot: number; dither: Float32Array } {
  return { linear: Float32Array.from(linear), encoded: Float32Array.from(encoded), contrastPivot, dither: Float32Array.from(dither) };
}

function encode(value: number): number {
  // The curves already keep RGB in range; protect table bounds from round-off.
  if (value <= 0) return 0;
  if (value >= 1) return 255;
  const position = value * 4096;
  const index = Math.floor(position);
  return encoded[index]! + (encoded[index + 1]! - encoded[index]!) * (position - index);
}

// Brightness and contrast are tone curves on perceptual lightness, the cube root of linear
// luminance. Both keep black and white fixed and return the ratio of new to old lightness;
// cubing it gives one linear-light gain per pixel, which keeps RGB proportions.

/** Darkening pulls midtones down and leaves the slope at black at 1, so deep shadows keep their
 * separation; brightening lifts midtones and rolls into white. Amount is −1 to 1. */
function brightnessRatio(lightness: number, amount: number): number {
  const shade = Math.max(0, 1 - lightness);
  return amount < 0
    ? 1 + amount * 1.46 * lightness * shade ** 1.3
    : 1 + amount * 1.39 * Math.sqrt(lightness) * shade ** 1.5;
}

/** An S-curve pivoting on sRGB 128. It reshapes midtones and leaves the slope at black and white
 * at 1, so more contrast never crushes shadows to black and less contrast never lifts black to
 * gray. Amount is −6 to 6; at either end the curve's slope stays above 0.6. */
function contrastRatio(lightness: number, amount: number): number {
  const shade = Math.max(0, 1 - lightness);
  return 1 + amount * lightness * shade * shade * (lightness - contrastPivot);
}

// Sample each curve once per pass instead of taking cube roots and powers per pixel. Tables
// are indexed by the square root of linear light: cheap to compute, and dense near black,
// where lightness changes fastest. Interpolation error stays far below one output byte.
const toneSamples = 4096;

interface ToneTables {
  /** The linear-light gain `q³` for a pixel of this luminance. */
  readonly gain: Float64Array;
  /** The largest gain a lift may give a pixel whose brightest channel has this value: as far
   * as the curve takes that channel's own lightness, or halfway to white if that is further.
   * Both stay below white, so no channel clips, and grays follow the curve exactly. */
  readonly cap: Float64Array;
}

function toneTables(amount: number, curve: (lightness: number, amount: number) => number): ToneTables {
  const gain = new Float64Array(toneSamples + 1);
  const cap = new Float64Array(toneSamples + 1);
  for (let index = 0; index <= toneSamples; index++) {
    // index / toneSamples is sqrt(Y), so the lightness cbrt(Y) is its 2/3 power.
    const lightness = (index / toneSamples) ** (2 / 3);
    const ratio = curve(lightness, amount);
    gain[index] = ratio * ratio * ratio;
    // Black has unlimited headroom; a large finite value keeps interpolation finite.
    cap[index] = index === 0 ? 1e30 : Math.max(ratio, (1 + lightness) / (2 * lightness)) ** 3;
  }
  return { gain, cap };
}

function sampleTone(table: Float64Array, value: number): number {
  const position = Math.sqrt(Math.min(1, Math.max(0, value))) * toneSamples;
  const index = Math.min(toneSamples - 1, Math.floor(position));
  return table[index]! + (table[index + 1]! - table[index]!) * (position - index);
}

/** One gain for a pixel's linear RGB from a curve of its luminance, capped where it lifts. */
function toneGain(tables: ToneTables, red: number, green: number, blue: number): number {
  const gain = sampleTone(tables.gain, 0.2126 * red + 0.7152 * green + 0.0722 * blue);
  return gain > 1 ? Math.min(gain, sampleTone(tables.cap, Math.max(red, green, blue))) : gain;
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

// Along a fixed Oklab hue/lightness, each linear RGB channel is a cubic in added chroma t,
// where the boosted chroma is (1 + t) times the original: v(t) = v + d1*t + d2*t² + d3*t³.
// A colour's headroom h is the largest t that keeps every channel in [0, 1]. The boost is
// t = amount * f(h), with f(h) = 0.9h / (1 + (0.9h)⁴)^¼: close to 1 for muted colours, which
// take the full boost, and below 0.9h for vivid ones, which keep gaining evenly across the
// slider without reaching the gamut edge.
const headroomShare = 0.9;
// Headroom is searched up to this t, where f is already within 0.2% of 1.
const headroomCap = 4;
// Halving the search interval 12 times finds the headroom to within 0.001.
const headroomSteps = 12;

/** Saturation boosts fade out below this Oklab lightness (about sRGB gray 48), so colour noise in
 * deep shadows is not amplified; reductions apply in full. */
const boostShadow = 0.3;

function boostChroma(lightness: number, a: number, b: number, amount: number, rgb: Float64Array): void {
  if (lightness < boostShadow) {
    const t = Math.max(0, lightness) / boostShadow;
    amount *= t * t * (3 - 2 * t);
  }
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
  const red = rgb[0]!; const green = rgb[1]!; const blue = rgb[2]!;
  const fits = (t: number): boolean => {
    const r = red + t * (r1 + t * (r2 + t * r3));
    const g = green + t * (g1 + t * (g2 + t * g3));
    const v = blue + t * (b1 + t * (b2 + t * b3));
    return r >= 0 && r <= 1 && g >= 0 && g <= 1 && v >= 0 && v <= 1;
  };
  // Muted colours fit the cap and keep the full boost; others halve a bracket around their
  // edge and keep its inside end, so the boost never passes the edge.
  let headroom = headroomCap;
  if (!fits(headroomCap)) {
    headroom = 0;
    let beyond = headroomCap;
    for (let step = 0; step < headroomSteps; step++) {
      const middle = (headroom + beyond) / 2;
      if (fits(middle)) headroom = middle; else beyond = middle;
    }
  }
  const share = headroomShare * headroom;
  const t = amount * share / Math.sqrt(Math.sqrt(1 + share ** 4));
  rgb[0] = rgb[0]! + t * (r1 + t * (r2 + t * r3));
  rgb[1] = rgb[1]! + t * (g1 + t * (g2 + t * g3));
  rgb[2] = rgb[2]! + t * (b1 + t * (b2 + t * b3));
}

const identity: AffineMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** @internal A filter look as colour operations applied, in order, to linear source RGB. */
export interface FilterRecipe {
  /** White balance: positive warms (more red, less blue), negative cools. Luminance is kept. */
  readonly warmth: number;
  /** Brightness and contrast curve amounts, as Finetune uses them: −1 to 1 and −6 to 6. */
  readonly brightness: number;
  readonly contrast: number;
  /** Oklab chroma factor: 0 is black and white, 1 unchanged; above 1 boosts within headroom. */
  readonly chroma: number;
  /** Oklab a/b offsets that tint shadows and highlights, fading toward the other end. */
  readonly shadows: readonly [number, number];
  readonly highlights: readonly [number, number];
  /** Linear-light black point: 0 keeps black, higher values lift it for a faded look. */
  readonly fade: number;
}

const plain: FilterRecipe = { warmth: 0, brightness: 0, contrast: 0, chroma: 1, shadows: [0, 0], highlights: [0, 0], fade: 0 };
const look = (recipe: Partial<FilterRecipe>): FilterRecipe => Object.freeze({ ...plain, ...recipe });

/** @internal The built-in looks. Strength blends each from the unfiltered pixel to the full look. */
export const filterRecipes: Readonly<Record<ImageFilterName, FilterRecipe>> = Object.freeze({
  vivid: look({ brightness: 0.05, contrast: 1.2, chroma: 1.35 }),
  warm: look({ warmth: 0.75, brightness: 0.05, chroma: 1.08 }),
  cool: look({ warmth: -0.5, contrast: 0.3, chroma: 0.95 }),
  fade: look({ warmth: 0.05, brightness: 0.08, contrast: -1.2, chroma: 0.8, fade: 0.016 }),
  film: look({ warmth: 0.2, contrast: 0.6, chroma: 0.85, shadows: [-0.015, -0.01], highlights: [0.008, 0.02], fade: 0.015 }),
  mono: look({ contrast: 0.6, chroma: 0 }),
  noir: look({ brightness: -0.25, contrast: 3, chroma: 0 }),
  dramatic: look({ warmth: -0.1, brightness: -0.15, contrast: 2.4, chroma: 0.8 }),
});

interface PreparedFilter {
  readonly recipe: FilterRecipe;
  readonly strength: number;
  /** Luminance-normalised white balance gains, or null for neutral warmth. */
  readonly gains: readonly [number, number, number] | null;
  readonly brightnessTones: ToneTables | null;
  readonly contrastTones: ToneTables | null;
  /** Whether the Oklab chroma or tint step changes anything. */
  readonly colour: boolean;
  readonly tinted: boolean;
}

/** @internal The white balance gains for a warmth: red and blue move apart, luminance stays. */
export function warmthGains(warmth: number): [number, number, number] {
  const red = 1 + 0.2 * warmth;
  const blue = 1 - 0.25 * warmth;
  const scale = 1 / (0.2126 * red + 0.7152 + 0.0722 * blue);
  return [red * scale, scale, blue * scale];
}

function prepareFilter(filter: ImageFilter | null): PreparedFilter | null {
  if (filter === null || filter.strength === 0) return null;
  const recipe = filterRecipes[filter.name];
  const tinted = recipe.shadows[0] !== 0 || recipe.shadows[1] !== 0 || recipe.highlights[0] !== 0 || recipe.highlights[1] !== 0;
  return {
    recipe,
    strength: filter.strength,
    gains: recipe.warmth === 0 ? null : warmthGains(recipe.warmth),
    brightnessTones: recipe.brightness === 0 ? null : toneTables(recipe.brightness, brightnessRatio),
    contrastTones: recipe.contrast === 0 ? null : toneTables(recipe.contrast, contrastRatio),
    colour: recipe.chroma !== 1 || tinted,
    tinted,
  };
}

/** Applies a prepared look to one linear RGB pixel in place, then blends it in by strength. */
function filterPixel(filter: PreparedFilter, rgb: Float64Array): void {
  const { recipe } = filter;
  const red0 = rgb[0]!; const green0 = rgb[1]!; const blue0 = rgb[2]!;
  let red = red0; let green = green0; let blue = blue0;
  if (filter.gains) {
    red *= filter.gains[0]; green *= filter.gains[1]; blue *= filter.gains[2];
    // As with exposure, a colour pushed past white fades toward white at the same luminance.
    const peak = Math.max(red, green, blue);
    if (peak > 1) {
      const target = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      if (target >= 1 || peak <= target) { red = green = blue = 1; }
      else {
        const keep = (1 - target) / (peak - target);
        red = target + (red - target) * keep; green = target + (green - target) * keep; blue = target + (blue - target) * keep;
      }
    }
  }
  if (filter.brightnessTones) {
    const gain = toneGain(filter.brightnessTones, red, green, blue);
    red *= gain; green *= gain; blue *= gain;
  }
  if (filter.contrastTones) {
    const gain = toneGain(filter.contrastTones, red, green, blue);
    red *= gain; green *= gain; blue *= gain;
  }
  if (filter.colour && (filter.tinted || !(red === green && green === blue))) {
    const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
    const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
    const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
    const lightness = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    rgb[0] = red; rgb[1] = green; rgb[2] = blue;
    if (recipe.chroma > 1) {
      boostChroma(lightness, a, b, recipe.chroma - 1, rgb);
    } else {
      // Tints fade from shadows to highlights by lightness, so neither end gets a cast.
      const shade = (1 - lightness) ** 2;
      const light = lightness * lightness;
      fromOklab(lightness, a * recipe.chroma + recipe.shadows[0] * shade + recipe.highlights[0] * light,
        b * recipe.chroma + recipe.shadows[1] * shade + recipe.highlights[1] * light, rgb);
      fitReducedChroma(lightness, rgb);
    }
    red = rgb[0]!; green = rgb[1]!; blue = rgb[2]!;
  }
  if (recipe.fade !== 0) {
    red = recipe.fade + (1 - recipe.fade) * red;
    green = recipe.fade + (1 - recipe.fade) * green;
    blue = recipe.fade + (1 - recipe.fade) * blue;
  }
  rgb[0] = red0 + (red - red0) * filter.strength;
  rgb[1] = green0 + (green - green0) * filter.strength;
  rgb[2] = blue0 + (blue - blue0) * filter.strength;
}

/** @internal Whether these edits leave every pixel unchanged. */
export function neutralEdits(adjustments: ImageAdjustments, filter: ImageFilter | null): boolean {
  return adjustments.brightness === 1 && adjustments.contrast === 1 && adjustments.saturation === 1 &&
    adjustments.exposure === 0 && (filter === null || filter.strength === 0);
}

// Results of the colour stages, by 24-bit colour, in a direct-mapped table reused across calls. A
// generation stamp marks entries from the current call, so starting a call clears nothing.
const colourCacheBits = 16;
let sharedColourCache: { keys: Int32Array; stamps: Int32Array; values: Float64Array; generation: number } | null = null;

function colourCache(): { keys: Int32Array; stamps: Int32Array; values: Float64Array; generation: number } {
  sharedColourCache ??= {
    keys: new Int32Array(1 << colourCacheBits), stamps: new Int32Array(1 << colourCacheBits),
    values: new Float64Array(3 << colourCacheBits), generation: 0,
  };
  if (++sharedColourCache.generation === 0x7fffffff) { sharedColourCache.stamps.fill(0); sharedColourCache.generation = 1; }
  return sharedColourCache;
}

/** @internal Applies the filter, then the adjustments, to pixels in place, in rows of `width`; alpha
 * is untouched and RGB is quantized only on write. The ordered dither follows the source image's
 * pixel grid: `toSource` maps a buffer pixel's centre to source coordinates, so a preview and an
 * export dither each image pixel the same way. */
export function applyAdjustments(data: Uint8ClampedArray, adjustments: ImageAdjustments, filter: ImageFilter | null,
  width: number, toSource: AffineMatrix = identity): void {
  if (neutralEdits(adjustments, filter)) return;
  const { brightness, contrast, saturation, exposure } = adjustments;
  const prepared = prepareFilter(filter);
  const exposureGain = 2 ** exposure;
  // Positive stops follow a rational shoulder on luminance that joins the linear response with
  // matching slope at 0.75, tends to zero strength at neutral, and maps exposed source white to
  // 1. Negative stops remain an exact light multiplier, including source white.
  const knee = 0.75;
  const shoulder = exposure > 0 ? (exposureGain - 1) / ((1 - knee) * (exposureGain - knee)) : 0;
  // The document's neutral values stay 1; 0 means the curve at full strength, not zero light.
  const brightnessTones = brightness === 1 ? null : toneTables(brightness - 1, brightnessRatio);
  const contrastTones = contrast === 1 ? null : toneTables(6 * (contrast - 1), contrastRatio);
  const rgb = new Float64Array(3);
  // Every stage before the dither depends only on a pixel's colour, and photos repeat colours, so each
  // colour's result is kept for this call; the dither, which depends on position, applies afterwards.
  const cache = colourCache();
  const out = new Float64Array(3);
  const transform = (red8: number, green8: number, blue8: number): void => {
    let red = linear[red8]!;
    let green = linear[green8]!;
    let blue = linear[blue8]!;
    if (prepared) {
      rgb[0] = red; rgb[1] = green; rgb[2] = blue;
      filterPixel(prepared, rgb);
      red = rgb[0]!; green = rgb[1]!; blue = rgb[2]!;
    }
    if (exposure !== 0) {
      let gain = exposureGain;
      const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      const exposed = luminance * gain;
      if (shoulder > 0 && exposed > knee) {
        const excess = exposed - knee;
        gain *= (knee + excess / (1 + shoulder * excess)) / exposed;
      }
      // One gain retains channel proportions, so colours brighten as much as grays.
      red *= gain;
      green *= gain;
      blue *= gain;
      // A colour brighter than its brightest channel can show fades toward white at the same
      // luminance and hue, as overexposed film does, instead of clipping or stalling.
      const peak = Math.max(red, green, blue);
      if (peak > 1) {
        const target = luminance * gain;
        if (target >= 1 || peak <= target) {
          red = green = blue = 1;
        } else {
          const keep = (1 - target) / (peak - target);
          red = target + (red - target) * keep;
          green = target + (green - target) * keep;
          blue = target + (blue - target) * keep;
        }
      }
    }
    if (brightnessTones) {
      const gain = toneGain(brightnessTones, red, green, blue);
      red *= gain;
      green *= gain;
      blue *= gain;
    }
    if (contrastTones) {
      const gain = toneGain(contrastTones, red, green, blue);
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
    out[0] = red; out[1] = green; out[2] = blue;
  };
  let column = 0;
  let row = 0;
  for (let offset = 0; offset < data.length; offset += 4) {
    // One offset for all three channels dithers lightness without adding colour noise.
    const x = column + 0.5;
    const y = row + 0.5;
    const sourceX = Math.floor(toSource.a * x + toSource.c * y + toSource.e);
    const sourceY = Math.floor(toSource.b * x + toSource.d * y + toSource.f);
    const nudge = dither[((sourceY & 7) << 3) | (sourceX & 7)]!;
    if (++column === width) { column = 0; row++; }
    const key = (data[offset]! << 16) | (data[offset + 1]! << 8) | data[offset + 2]!;
    const slot = Math.imul(key, 0x9e3779b1) >>> (32 - colourCacheBits);
    const at = slot * 3;
    if (cache.stamps[slot] !== cache.generation || cache.keys[slot] !== key) {
      transform(data[offset]!, data[offset + 1]!, data[offset + 2]!);
      cache.stamps[slot] = cache.generation;
      cache.keys[slot] = key;
      cache.values[at] = out[0]!; cache.values[at + 1] = out[1]!; cache.values[at + 2] = out[2]!;
    }
    data[offset] = encode(cache.values[at]!) + nudge;
    data[offset + 1] = encode(cache.values[at + 1]!) + nudge;
    data[offset + 2] = encode(cache.values[at + 2]!) + nudge;
  }
}
