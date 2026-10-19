# Preview performance

Run from the workspace root:

```sh
pnpm benchmark:preview
```

This opt-in native Chromium benchmark builds the core/browser packages and writes
JSON to `artifacts/preview-performance/latest.json` (ignored by Git). It is separate
from `pnpm check` and has no timing thresholds. `PREVIEW_BENCH_OUTPUT` changes the
destination; relative paths resolve from `packages/browser`.

Headless Chromium can use software graphics. The report includes the WebGL renderer
when the browser exposes it. On a Mac with Metal support, compare the existing CPU
pass with automatic acceleration using the same backend:

```sh
WEBGL_ANGLE=metal PREVIEW_BENCH_CPU=1 PREVIEW_BENCH_OUTPUT=../../artifacts/preview-performance/cpu-metal.json pnpm benchmark:preview
WEBGL_ANGLE=metal PREVIEW_BENCH_OUTPUT=../../artifacts/preview-performance/gpu-metal.json pnpm benchmark:preview
```

`WEBGL_ANGLE` is an optional Chromium launch override; choose a backend supported by
the machine or omit it. The browser and UI correctness suites also accept it.
`PREVIEW_BENCH_CPU=1` replaces only the internal GPU factory with a null factory in
the benchmark's main and worker module graphs. It exercises the actual CPU fallback
while retaining native Canvas 2D acceleration. It does not modify production builds,
document values, or rendering resolution. The report records `forcedCPU` explicitly.
`gpuColorPassAvailable` records whether the main thread can initialize the optional
pass; it is false for deliberately declined software contexts even if WebGL exists.

Run comparisons sequentially with other test/browser workloads idle. Repeat runs
before drawing conclusions about small differences; these short measurements are
diagnostics, not statistically stable release gates.

## Workload and metrics

- The bundled, generated coastal photo is 1642 × 958. A second workload upsamples
  that same image to 4096 × 2390 (about 10 MP). This exercises larger source handling;
  it does not represent a separate photograph with natural 10 MP detail.
- A 900 × 600 display area is represented by 900 × 600 and 1800 × 1200 destination
  buffers, equivalent to display densities 1 and 2. Both retain their exact pixels
  throughout adjustments; the benchmark does not reduce drag resolution.
- Brightness, contrast, saturation, and exposure each sweep ten non-neutral values.
  Kernel/render timings follow warm-up. Each metric records its sample count,
  median, and p95. With ten or fewer samples, p95 is the largest observation.
- `kernelMs` measures the existing CPU color loop on destination pixels. Resetting
  the working bytes is outside that interval.
- `renderMs` measures the warmed interactive renderer through Canvas 2D draw
  submission. GPU commands can finish asynchronously; this is not GPU execution time.
- `inputToCanvasMs` measures nine sequential controller updates through scheduling,
  a real worker, bitmap delivery, and target-canvas draw submission. Each update
  waits for its frame. It does not simulate a burst of pointer events or measure
  the monitor's physical presentation latency.
- `firstInputMs` records the first controller update separately, including worker
  initialization and cache construction. It follows the renderer benchmark, so
  shared browser shader caches can already be warm; it is not a cold application
  startup measurement.

## Why an optional GPU color pass

The CPU profile isolated color math: on a Retina-sized buffer, saturation consumed
about 130 ms of a roughly 133 ms render. Moving work to a worker protected the UI
thread but could not make that frame arrive sooner. Reducing resolution had already
caused visible blur, so the optimization keeps the same destination pixels.

The resulting WebGL2 pass implements the existing bounded brightness, luminance
contrast, Oklab saturation, and exposure equations, including the shared sRGB transfer
tables. It has no runtime dependencies and no public API. Canvas 2D keeps geometry,
annotations, source-quality refinement, and export. The CPU implementation remains
the color reference; it is also the fallback for small buffers and unavailable,
unsupported, or lost contexts.

Initialization requests
[`failIfMajorPerformanceCaveat`](https://registry.khronos.org/webgl/specs/latest/1.0/#WEBGLCONTEXTATTRIBUTES)
so the browser can decline a slow software context. This matters: forcing the color
shader through SwiftShader improved saturation but made simpler controls slower.
Because explicitly enabled SwiftShader can ignore that flag, the factory also
declines it when exposed through the renderer-info extension. Other software
backends depend on the browser's caveat reporting; this is not a universal
performance guarantee.

Native color tests compare random colors, a gray ramp, gamut boundaries, extremes,
combined controls, and all alpha levels with the CPU reference. Opaque color error
is bounded to one RGB byte in those fixtures; translucent pixels allow one stored
premultiplied RGB byte after canvas conversion, with exact alpha. The held-pointer
UI regression still checks fine detail before release. PNG exports use the unchanged
CPU source-quality path.

## Recorded comparison

Measurements below use an Apple M1 Pro, Chromium 156.0.8078.4, and ANGLE Metal on
2026-10-19. They describe this machine and test build, not every browser or device.
Raw reports remain in the ignored artifacts directory.

Median controller input-to-canvas submission in milliseconds, original photo:

| Control | Density 1 CPU | Density 1 accelerated | Density 2 CPU | Density 2 accelerated |
| --- | ---: | ---: | ---: | ---: |
| Brightness | 16.7 | 16.5 | 32.1 | 16.6 |
| Contrast | 16.7 | 16.5 | 62.3 | 16.5 |
| Saturation | 50.2 | 16.8 | 140.8 | 16.6 |
| Exposure | 16.9 | 16.7 | 27.4 | 16.7 |

At density 2, saturation p95 decreased from 142.5 to 17.5 ms. The upsampled source
had similar saturation medians: 137.6 ms CPU versus 16.5 ms accelerated. These are
warmed updates; the first controller input on the accelerated path ranged from
24.2 to 63.6 ms across workloads. Scheduling at roughly one 60 Hz frame limits the
warm input-to-canvas measurement even when draw submission itself is much cheaper.

The normal three-engine suite and the targeted GPU checks remain separate from
these timings. A full Chromium run with the optional Metal override also exposes
an existing Canvas 2D fractional-crop coverage discrepancy: a half-pixel red crop
produces alpha 96 instead of the expected 126–129. Reproducing that case using the
committed `f3eb811` renderer gives the same result; it is unrelated to the optional
color pass and remains a follow-up for geometry rendering. Do not interpret the
performance result as a clean full-suite result for that launch override.
