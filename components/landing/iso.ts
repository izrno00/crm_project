// Isometric projection helpers for the landing page's line drawings (components/landing/value-graphics.tsx).
// World axes: x runs down-right, y runs down-left, z runs up. One world unit is one SVG user unit.

export type Point3 = readonly [x: number, y: number, z: number];

const COS30 = Math.cos(Math.PI / 6);

export function project([x, y, z]: Point3): [number, number] {
  return [(x - y) * COS30, (x + y) * 0.5 - z];
}

const fmt = (n: number) => Number(n.toFixed(2));

/** A polygon or polyline `points` attribute. */
export function points(...ps: Point3[]): string {
  return ps.map((p) => project(p).map(fmt).join(",")).join(" ");
}

/** A closed path through the points, for building shapes with holes (fill-rule evenodd). */
function closedPath(ps: Point3[]): string {
  return ps.map((p, i) => `${i === 0 ? "M" : "L"}${project(p).map(fmt).join(" ")}`).join(" ") + " Z";
}

/** Line endpoints as `<line>` props. */
export function line(a: Point3, b: Point3) {
  const [x1, y1] = project(a).map(fmt);
  const [x2, y2] = project(b).map(fmt);
  return { x1, y1, x2, y2 };
}

/** The flat rectangle x0..x1 × y0..y1 at height z, as polygon points. */
export function rect(x0: number, y0: number, x1: number, y1: number, z: number): string {
  return points([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
}

/**
 * The three faces of a box that face the viewer: the top, the x = x1 face (front right)
 * and the y = y1 face (front left). Draw them in the order left, right, top.
 */
export function box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) {
  return {
    top: rect(x0, y0, x1, y1, z1),
    right: points([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
    left: points([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]),
  };
}

/** A rectangular rim at height z: the outer rectangle minus one inset by `wall` (fill-rule evenodd). */
export function rim(x0: number, y0: number, x1: number, y1: number, wall: number, z: number): string {
  return [
    closedPath([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]),
    closedPath([[x0 + wall, y0 + wall, z], [x1 - wall, y0 + wall, z], [x1 - wall, y1 - wall, z], [x0 + wall, y1 - wall, z]]),
  ].join(" ");
}
