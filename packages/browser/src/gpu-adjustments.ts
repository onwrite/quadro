import { adjustmentTables, filterRecipes, warmthGains } from './adjustments.js';
import type { AffineMatrix, ImageAdjustments, ImageFilter } from '@onwrite/quadro-core';

const vertex = `#version 300 es
void main() {
  vec2 position = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
}`;

// The CPU implementation in adjustments.ts remains the source/export reference.
// Keep these equations in sync; gpu-adjustments.test.ts checks their byte accuracy.
const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D sourcePixels;
uniform sampler2D decodeTable;
uniform sampler2D encodeTable;
uniform vec4 settings;
uniform float contrastPivot;
uniform float dither[64];
uniform vec3 toSourceX;
uniform vec3 toSourceY;
// The filter look: whether it applies, white balance gains, brightness and contrast curve
// amounts, Oklab chroma factor, shadow and highlight tints, and fade and strength.
uniform bool filterOn;
uniform vec3 filterGains;
uniform vec2 filterTone;
uniform float filterChroma;
uniform vec4 filterTints;
uniform vec2 filterMix;
out vec4 color;

float decode(float value) {
  return texelFetch(decodeTable, ivec2(int(round(value * 255.0)), 0), 0).r;
}
float encode(float value) {
  if (value <= 0.0) return 0.0;
  if (value >= 1.0) return 255.0;
  float position = value * 4096.0;
  int index = int(floor(position));
  float first = texelFetch(encodeTable, ivec2(index & 255, index >> 8), 0).r;
  int next = index + 1;
  float second = texelFetch(encodeTable, ivec2(next & 255, next >> 8), 0).r;
  return first + (second - first) * fract(position);
}
vec3 lmsToRgb(vec3 value) {
  return vec3(dot(vec3(4.0767416621, -3.3077115913, 0.2309699292), value),
    dot(vec3(-1.2684380046, 2.6097574011, -0.3413193965), value),
    dot(vec3(-0.0041960863, -0.7034186147, 1.7076147010), value));
}
vec3 roots(float lightness, vec2 chroma) {
  return lightness + vec3(dot(vec2(0.3963377774, 0.2158037573), chroma),
    dot(vec2(-0.1055613458, -0.0638541728), chroma),
    dot(vec2(-0.0894841775, -1.2914855480), chroma));
}
float brightnessRatio(float lightness, float amount) {
  float shade = max(0.0, 1.0 - lightness);
  return amount < 0.0 ? 1.0 + amount * 1.46 * lightness * pow(shade, 1.3)
    : 1.0 + amount * 1.39 * sqrt(lightness) * pow(shade, 1.5);
}
float contrastRatio(float lightness, float amount) {
  float shade = max(0.0, 1.0 - lightness);
  return 1.0 + amount * lightness * shade * shade * (lightness - contrastPivot);
}
float toneRatio(float lightness, float amount, bool contrast) {
  return contrast ? contrastRatio(lightness, amount) : brightnessRatio(lightness, amount);
}
vec3 tone(vec3 rgb, float amount, bool contrast) {
  float ratio = toneRatio(pow(max(0.0, dot(rgb, vec3(0.2126, 0.7152, 0.0722))), 1.0 / 3.0), amount, contrast);
  if (ratio > 1.0) {
    float peak = pow(max(0.0, max(rgb.r, max(rgb.g, rgb.b))), 1.0 / 3.0);
    ratio = min(ratio, max(toneRatio(peak, amount, contrast), (1.0 + peak) / (2.0 * peak)));
  }
  return rgb * (ratio * ratio * ratio);
}
bool fits(vec3 rgb, vec3 first, vec3 second, vec3 third, float t) {
  vec3 value = rgb + t * (first + t * (second + t * third));
  return all(greaterThanEqual(value, vec3(0.0))) && all(lessThanEqual(value, vec3(1.0)));
}
vec3 boost(vec3 rgb, float lightness, vec2 chroma, float amount) {
  if (lightness < 0.3) {
    float t = max(0.0, lightness) / 0.3;
    amount *= t * t * (3.0 - 2.0 * t);
  }
  vec3 k = roots(0.0, chroma);
  vec3 lms = lightness + k;
  vec3 first = lmsToRgb(3.0 * lms * lms * k);
  vec3 second = lmsToRgb(3.0 * lms * k * k);
  vec3 third = lmsToRgb(k * k * k);
  float headroom = 4.0;
  if (!fits(rgb, first, second, third, 4.0)) {
    headroom = 0.0;
    float beyond = 4.0;
    for (int step = 0; step < 12; step++) {
      float middle = 0.5 * (headroom + beyond);
      if (fits(rgb, first, second, third, middle)) headroom = middle; else beyond = middle;
    }
  }
  float share = 0.9 * headroom;
  float t = amount * share / sqrt(sqrt(1.0 + share * share * share * share));
  return rgb + t * (first + t * (second + t * third));
}
// A colour past white fades toward white at the same luminance.
vec3 fitWhite(vec3 rgb) {
  float peak = max(rgb.r, max(rgb.g, rgb.b));
  if (peak <= 1.0) return rgb;
  float target = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  if (target >= 1.0 || peak <= target) return vec3(1.0);
  return target + (rgb - target) * ((1.0 - target) / (peak - target));
}
// A colour outside sRGB blends toward the neutral of its Oklab lightness until it fits.
vec3 fitNeutral(vec3 rgb, float lightness) {
  float minimum = min(rgb.r, min(rgb.g, rgb.b));
  float maximum = max(rgb.r, max(rgb.g, rgb.b));
  if (minimum >= 0.0 && maximum <= 1.0) return rgb;
  float gray = lightness * lightness * lightness;
  float scale = min(1.0, min(minimum < 0.0 ? gray / (gray - minimum) : 1.0,
    maximum > 1.0 ? (1.0 - gray) / (maximum - gray) : 1.0));
  return gray + (rgb - gray) * scale;
}
// Oklab lightness and a/b chroma of linear RGB.
float oklab(vec3 rgb, out vec2 chroma) {
  vec3 lms = pow(max(vec3(0.0), vec3(dot(rgb, vec3(0.4122214708, 0.5363325363, 0.0514459929)),
    dot(rgb, vec3(0.2119034982, 0.6806995451, 0.1073969566)),
    dot(rgb, vec3(0.0883024619, 0.2817188376, 0.6299787005)))), vec3(1.0 / 3.0));
  chroma = vec2(dot(lms, vec3(1.9779984951, -2.4285922050, 0.4505937099)),
    dot(lms, vec3(0.0259040371, 0.7827717662, -0.8086757660)));
  return dot(lms, vec3(0.2104542553, 0.7936177850, -0.0040720468));
}
vec3 filterPixel(vec3 original) {
  vec3 rgb = fitWhite(original * filterGains);
  if (filterTone.x != 0.0) rgb = tone(rgb, filterTone.x, false);
  if (filterTone.y != 0.0) rgb = tone(rgb, filterTone.y, true);
  bool tinted = any(notEqual(filterTints, vec4(0.0)));
  if ((filterChroma != 1.0 || tinted) && (tinted || !(rgb.r == rgb.g && rgb.g == rgb.b))) {
    vec2 chroma;
    float lightness = oklab(rgb, chroma);
    if (filterChroma > 1.0) rgb = boost(rgb, lightness, chroma, filterChroma - 1.0);
    else {
      float shade = (1.0 - lightness) * (1.0 - lightness);
      vec3 root = roots(lightness, chroma * filterChroma + filterTints.xy * shade + filterTints.zw * lightness * lightness);
      rgb = fitNeutral(lmsToRgb(root * root * root), lightness);
    }
  }
  rgb = filterMix.x + (1.0 - filterMix.x) * rgb;
  return original + (rgb - original) * filterMix.y;
}
void main() {
  ivec2 coordinate = ivec2(gl_FragCoord.xy);
  coordinate.y = textureSize(sourcePixels, 0).y - 1 - coordinate.y;
  vec4 source = texelFetch(sourcePixels, coordinate, 0);
  vec3 rgb = vec3(decode(source.r), decode(source.g), decode(source.b));
  if (filterOn) rgb = filterPixel(rgb);
  if (settings.w != 0.0) {
    float gain = exp2(settings.w);
    float exposed = dot(rgb, vec3(0.2126, 0.7152, 0.0722)) * gain;
    if (settings.w > 0.0 && exposed > 0.75) {
      float shoulder = (gain - 1.0) / (0.25 * (gain - 0.75));
      float excess = exposed - 0.75;
      gain *= (0.75 + excess / (1.0 + shoulder * excess)) / exposed;
    }
    rgb = fitWhite(rgb * gain);
  }
  if (settings.x != 1.0) rgb = tone(rgb, settings.x - 1.0, false);
  if (settings.y != 1.0) rgb = tone(rgb, 6.0 * (settings.y - 1.0), true);
  if (settings.z != 1.0 && !(rgb.r == rgb.g && rgb.g == rgb.b)) {
    vec2 chroma;
    float lightness = oklab(rgb, chroma);
    if (settings.z == 0.0) rgb = vec3(lightness * lightness * lightness);
    else if (settings.z > 1.0) rgb = boost(rgb, lightness, chroma, settings.z - 1.0);
    else {
      vec3 lmsRoot = roots(lightness, chroma * settings.z);
      rgb = fitNeutral(lmsToRgb(lmsRoot * lmsRoot * lmsRoot), lightness);
    }
  }
  // Match Uint8ClampedArray quantization, with the CPU's ordered dither at the same source
  // position; let Canvas handle premultiplication.
  vec3 centre = vec3(vec2(coordinate) + 0.5, 1.0);
  ivec2 sourcePixel = ivec2(floor(vec2(dot(toSourceX, centre), dot(toSourceY, centre))));
  float nudge = dither[((sourcePixel.y & 7) << 3) | (sourcePixel.x & 7)];
  rgb = roundEven(vec3(encode(rgb.r), encode(rgb.g), encode(rgb.b)) + nudge) / 255.0;
  color = vec4(rgb, source.a);
}`;

/** @internal Optional color pass. Canvas 2D still owns geometry and annotations. `toSource` maps
 * a pixel's centre to source coordinates, placing the dither as the CPU reference does. */
export function createGpuAdjustments(pixels: ImageData, toSource: AffineMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) {
  const canvas = typeof OffscreenCanvas !== 'undefined'
    ? new OffscreenCanvas(pixels.width, pixels.height) : document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  const attributes = { alpha: true, premultipliedAlpha: false, antialias: false, failIfMajorPerformanceCaveat: true,
    depth: false, stencil: false, preserveDrawingBuffer: true };
  const gl = (() => {
    try {
      const context = canvas.getContext('webgl2', attributes);
      return context && 'texStorage2D' in context ? context : null;
    } catch { return null; }
  })();
  if (!gl) { canvas.width = canvas.height = 0; return null; }
  const shaders: WebGLShader[] = [];
  const textures: WebGLTexture[] = [];
  let program: WebGLProgram | null = null;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const shader of shaders) gl.deleteShader(shader);
    for (const texture of textures) gl.deleteTexture(texture);
    if (program) gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.width = canvas.height = 0;
  };
  try {
    // Some explicitly enabled software contexts ignore the performance caveat.
    // The benchmark showed SwiftShader slowing brightness/exposure versus CPU.
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    if (debug && /SwiftShader/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))) {
      throw new Error('Software color acceleration is slower than the CPU fallback.');
    }
    if ((gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) < 23 ||
      Math.max(pixels.width, pixels.height, 256) > gl.getParameter(gl.MAX_TEXTURE_SIZE) ||
      gl.drawingBufferWidth !== pixels.width || gl.drawingBufferHeight !== pixels.height) {
      throw new Error('Unsupported GPU limits.');
    }
    program = gl.createProgram();
    if (!program) throw new Error('GPU program unavailable.');
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('GPU shader unavailable.');
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('GPU shader compilation failed.');
    gl.useProgram(program);
    const tables = adjustmentTables();
    const texture = (unit: number, name: string, width: number, height: number, data: Uint8ClampedArray | Float32Array) => {
      const value = gl.createTexture();
      if (!value) throw new Error('GPU texture unavailable.');
      textures.push(value);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, value);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const floating = data instanceof Float32Array;
      gl.texImage2D(gl.TEXTURE_2D, 0, floating ? gl.R32F : gl.RGBA8, width, height, 0,
        floating ? gl.RED : gl.RGBA, floating ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
      gl.uniform1i(gl.getUniformLocation(program!, name), unit);
    };
    texture(0, 'sourcePixels', pixels.width, pixels.height, pixels.data);
    texture(1, 'decodeTable', tables.linear.length, 1, tables.linear);
    const encodePixels = new Float32Array(256 * 17);
    encodePixels.set(tables.encoded);
    texture(2, 'encodeTable', 256, 17, encodePixels);
    gl.uniform1f(gl.getUniformLocation(program, 'contrastPivot'), tables.contrastPivot);
    gl.uniform1fv(gl.getUniformLocation(program, 'dither'), tables.dither);
    gl.uniform3f(gl.getUniformLocation(program, 'toSourceX'), toSource.a, toSource.c, toSource.e);
    gl.uniform3f(gl.getUniformLocation(program, 'toSourceY'), toSource.b, toSource.d, toSource.f);
    const settings = gl.getUniformLocation(program, 'settings');
    const filterUniforms = {
      on: gl.getUniformLocation(program, 'filterOn'), gains: gl.getUniformLocation(program, 'filterGains'),
      tone: gl.getUniformLocation(program, 'filterTone'), chroma: gl.getUniformLocation(program, 'filterChroma'),
      tints: gl.getUniformLocation(program, 'filterTints'), mix: gl.getUniformLocation(program, 'filterMix'),
    };
    gl.viewport(0, 0, pixels.width, pixels.height);
    gl.disable(gl.DITHER);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('GPU texture upload failed.');
    return {
      canvas,
      render(adjustments: ImageAdjustments, filter: ImageFilter | null = null): boolean {
        if (disposed || gl.isContextLost()) return false;
        try {
          gl.uniform4f(settings, adjustments.brightness, adjustments.contrast, adjustments.saturation, adjustments.exposure);
          const recipe = filter && filter.strength > 0 ? filterRecipes[filter.name] : null;
          gl.uniform1i(filterUniforms.on, recipe ? 1 : 0);
          if (recipe) {
            gl.uniform3fv(filterUniforms.gains, warmthGains(recipe.warmth));
            gl.uniform2f(filterUniforms.tone, recipe.brightness, recipe.contrast);
            gl.uniform1f(filterUniforms.chroma, recipe.chroma);
            gl.uniform4f(filterUniforms.tints, ...recipe.shadows, ...recipe.highlights);
            gl.uniform2f(filterUniforms.mix, recipe.fade, filter!.strength);
          }
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          return !gl.isContextLost();
        } catch { return false; }
      },
      dispose,
    };
  } catch { dispose(); return null; }
}
