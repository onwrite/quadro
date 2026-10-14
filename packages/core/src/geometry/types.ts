/** A point in continuous coordinates. Inputs must contain finite numbers. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Width and height in continuous coordinates. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * An axis-aligned rectangle with a top-left origin and non-negative dimensions.
 * Use normalizeRect for rectangles with signed dimensions, such as a drag area.
 */
export interface Rect extends Point, Size {}

/**
 * A column-vector affine transform using the Canvas/CSS coefficient convention:
 *
 *     [ a c e ]   [ x ]
 *     [ b d f ] × [ y ]
 *     [ 0 0 1 ]   [ 1 ]
 *
 * Inputs must contain finite numbers. Coordinates use x-right/y-down axes.
 */
export interface AffineMatrix {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}
