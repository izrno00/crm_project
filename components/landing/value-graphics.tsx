import type { CSSProperties, ReactNode } from "react";
import { box, line, points, rect, rim } from "@/components/landing/iso";

// The value section's isometric line drawings (docs/ui-rules.md, landing animation pass).
// Each figure is split into depth layers, drawn back to front. The column's cursor position
// (--vc-x, --vc-y) tilts the whole figure and shifts each layer by its depth, and hovering
// (--vc-lift) spreads the layers apart (app/globals.css, "Landing value section").
// The `vc-accent` layer turns primary on hover. Each figure is centred on (cx, cy) and zoomed by its
// viewBox width (`size`), so the three carry the same visual weight; strokes don't scale.

const VIEW_RATIO = 250 / 244;

function Figure({ cx, cy, size, children }: { cx: number; cy: number; size: number; children: ReactNode }) {
  const height = size * VIEW_RATIO;
  return (
    <div className="vc-tilt h-full">
      <svg
        viewBox={`${cx - size / 2} ${cy - height / 2} ${size} ${height}`}
        aria-hidden="true"
        focusable="false"
        className="iso h-full w-auto overflow-visible"
      >
        {children}
      </svg>
    </div>
  );
}

type LayerProps = {
  depth: number;
  accent?: boolean;
  /** The hover spread per unit of depth, in screen px. Defaults to straight up (0, -9). */
  spread?: { x: number; y: number };
  children: ReactNode;
};

function Layer({ depth, accent = false, spread, children }: LayerProps) {
  const style = { "--d": depth, ...(spread && { "--lx": `${spread.x}px`, "--ly": `${spread.y}px` }) } as CSSProperties;
  return (
    <g className={accent ? "vc-layer vc-accent" : "vc-layer"} style={style}>
      {children}
    </g>
  );
}

/** A solid box: its two front faces and its top. */
function Solid({ x0, y0, x1, y1, z0, z1 }: Record<"x0" | "y0" | "x1" | "y1" | "z0" | "z1", number>) {
  const f = box(x0, y0, x1, y1, z0, z1);
  return (
    <>
      <polygon points={f.left} className="f-side" />
      <polygon points={f.right} className="f-side" />
      <polygon points={f.top} className="f-top" />
    </>
  );
}

// 01 Capture: inquiries (envelopes) stacked above an open inbox tray, about to drop in.
const TRAY = { x1: 140, y1: 110, h: 26, wall: 6, floor: 4 };
const SHEET = { x0: 15, y0: 15, x1: 125, y1: 95, thickness: 3, first: 36, gap: 11, count: 4 };

export function CaptureGraphic() {
  const { x1, y1, h, wall, floor } = TRAY;
  const s = SHEET;
  const top = s.first + (s.count - 1) * s.gap + s.thickness;
  const midX = (s.x0 + s.x1) / 2;
  return (
    <Figure cx={12} cy={20} size={244}>
      <Layer depth={0}>
        {/* Inside the tray: the floor with the dashed spot where the stack lands, then the back walls. */}
        <polygon points={rect(wall, wall, x1 - wall, y1 - wall, floor)} className="f-top" />
        <polygon points={rect(s.x0, s.y0, s.x1, s.y1, floor)} className="dash" />
        <polygon points={points([wall, wall, floor], [wall, y1 - wall, floor], [wall, y1 - wall, h], [wall, wall, h])} className="f-side" />
        <polygon points={points([wall, wall, floor], [x1 - wall, wall, floor], [x1 - wall, wall, h], [wall, wall, h])} className="f-side" />
        {/* Outside: the two front walls, the rim and a handle slot. */}
        <polygon points={points([0, y1, 0], [x1, y1, 0], [x1, y1, h], [0, y1, h])} className="f-side" />
        <polygon points={points([x1, 0, 0], [x1, y1, 0], [x1, y1, h], [x1, 0, h])} className="f-side" />
        <path d={rim(0, 0, x1, y1, wall, h)} className="f-top" fillRule="evenodd" />
        <polygon points={points([52, y1, 9], [88, y1, 9], [88, y1, 16], [52, y1, 16])} />
      </Layer>
      {Array.from({ length: s.count }, (_, i) => {
        const z0 = s.first + i * s.gap;
        const isTop = i === s.count - 1;
        return (
          <Layer key={i} depth={i + 1} accent={isTop}>
            <Solid x0={s.x0} y0={s.y0} x1={s.x1} y1={s.y1} z0={z0} z1={z0 + s.thickness} />
            {isTop ? (
              <>
                {/* The envelope: its flap from the back edge, and two address lines. */}
                <polyline points={points([s.x0, s.y0, top], [midX, s.y0 + 42, top], [s.x1, s.y0, top])} />
                <line {...line([s.x0 + 14, s.y1 - 22, top], [s.x0 + 54, s.y1 - 22, top])} />
                <line {...line([s.x0 + 14, s.y1 - 13, top], [s.x0 + 40, s.y1 - 13, top])} />
              </>
            ) : null}
          </Layer>
        );
      })}
    </Figure>
  );
}

// 02 Organize: a status board with three lanes, each holding a stack of blocks of uneven height.
// Hovering spreads every stack apart, block by block. Columns are drawn back (x = 0) to front, and
// each block is its own layer, so a lifted back block never covers a nearer one.
const BLOCK = 30;
const BLOCK_GAP = 3;
const LANE_PITCH = 44;
const STACKS = [2, 3, 1];
const ACCENT_STACK = 1;
const BOARD = { x0: -12, y0: -12, x1: 2 * LANE_PITCH + BLOCK + 12, y1: BLOCK + 12, h: 6 };

export function OrganizeGraphic() {
  return (
    <Figure cx={38} cy={0} size={200}>
      <Layer depth={0}>
        <Solid x0={BOARD.x0} y0={BOARD.y0} x1={BOARD.x1} y1={BOARD.y1} z0={-BOARD.h} z1={0} />
        {/* A dashed lane under each stack. */}
        {STACKS.map((_, col) => {
          const x0 = col * LANE_PITCH;
          return <polygon key={col} points={rect(x0 - 5, -5, x0 + BLOCK + 5, BLOCK + 5, 0)} className="dash" />;
        })}
      </Layer>
      {STACKS.map((height, col) => {
        const x0 = col * LANE_PITCH;
        const x1 = x0 + BLOCK;
        return Array.from({ length: height }, (_, level) => {
          const z0 = level * (BLOCK + BLOCK_GAP);
          const z1 = z0 + BLOCK;
          const isTop = level === height - 1;
          return (
            <Layer key={`${col}-${level}`} depth={level + 1} accent={isTop && col === ACCENT_STACK}>
              <Solid x0={x0} y0={0} x1={x1} y1={BLOCK} z0={z0} z1={z1} />
              {isTop ? (
                <>
                  {/* A card's two text lines on the top block of each stack. */}
                  <line {...line([x0 + 8, 9, z1], [x0 + 22, 9, z1])} />
                  <line {...line([x0 + 8, 15, z1], [x0 + 17, 15, z1])} />
                </>
              ) : null}
            </Layer>
          );
        });
      })}
    </Figure>
  );
}

// 03 Follow up: a row of upright plates (messages) on a dashed timeline, tallest at the back.
// Hovering slides them apart along the timeline, which uncovers each plate's message lines.
const PLATE = { pitch: 14, thickness: 3, depth: 60, heights: [84, 74, 64, 54, 44, 34] };
// One unit of depth slides a plate 6 world units along +x: (6·cos30, 6·sin30) on screen.
const PLATE_SPREAD = { x: 5.2, y: 3 };

export function FollowUpGraphic() {
  const { pitch, thickness, depth, heights } = PLATE;
  const last = heights.length - 1;
  const railY = depth / 2;
  return (
    <Figure cx={10} cy={-17} size={196}>
      <Layer depth={0}>
        <line {...line([-10, railY, 0], [last * pitch + 50, railY, 0])} className="dash" />
      </Layer>
      {heights.map((h, i) => {
        const x0 = i * pitch;
        const x1 = x0 + thickness;
        return (
          <Layer key={i} depth={i} accent={i === last} spread={PLATE_SPREAD}>
            <Solid x0={x0} y0={0} x1={x1} y1={depth} z0={0} z1={h} />
            {/* Message lines near the top of the plate's face. */}
            <line {...line([x1, 10, h - 8], [x1, 40, h - 8])} />
            <line {...line([x1, 10, h - 15], [x1, 30, h - 15])} />
          </Layer>
        );
      })}
    </Figure>
  );
}
