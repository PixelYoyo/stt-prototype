import { geoDistance, geoOrthographic, type GeoProjection } from "d3-geo";
import type { LonLat, ViewId } from "./data";
import globeDots from "./globe-dots.json";

/**
 * From scripts/generate-globe-dots.mjs: for each view, the dots that sit on
 * Figma's even grid when the globe rests on that view, as flat
 * [lon, lat, region, country, …].
 */
const DOTS = globeDots.views as Record<ViewId, number[]>;
/** Country names in the order used by the dots' country index (1-based; 0 = none). */
export const DOT_COUNTRIES = globeDots.countries as string[];

// Matches the Figma globe artwork (640px sphere).
const DOT_RADIUS = 2.97 / 640;
const DOT_COLOR = [0xd3, 0xd3, 0xd3];
const DOT_COLOR_FOCUS = [0xa3, 0xa3, 0xa3];
/** Dot opacity is rounded to these steps so dots can be drawn in a few batches. */
const ALPHA_STEPS = 12;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Opacity near the edge of the sphere, from how directly a dot faces the
 * viewer (1 at the centre, 0 at the edge). At rest only the last sliver
 * fades, so the edge matches Figma. While turning (`motion` → 1) dots fade
 * well before the edge, where they would otherwise bunch into stripes.
 */
function edgeFade(facing: number, motion: number) {
  const atRest = smoothstep(0, 0.12, facing);
  const turning = smoothstep(0.1, 0.55, facing);
  return atRest + (turning - atRest) * motion;
}

/**
 * How dark each group of dots is, 0–1.
 * - region: indexed by region id (0 = none, 1 = APAC, 2 = EMEA)
 * - country: indexed by country index (0 unused); when a country is
 *   selected only its dots are dark, as in the Figma "Click on a country".
 */
export type Shade = { region: number[]; country: number[] };

export const emptyShade = (): Shade => ({ region: [0, 0, 0], country: new Array(DOT_COUNTRIES.length + 1).fill(0) });

/** Which views' dot sets to draw, and how opaque (they crossfade while rotating). */
export type DotLayer = { view: ViewId; alpha: number };

/** Orthographic projection centred on `center`, filling a square of `size` px. */
export function createProjection(center: LonLat, size: number): GeoProjection {
  return geoOrthographic()
    .rotate([-center[0], -center[1], 0])
    .scale(size / 2)
    .translate([size / 2, size / 2])
    .clipAngle(90);
}

function mix(a: number[], b: number[], t: number) {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/**
 * @param motion 0 at rest, up to 1 mid-rotation: softens the edge while the
 *               globe turns.
 */
export function drawGlobe(
  ctx: CanvasRenderingContext2D,
  size: number,
  center: LonLat,
  shade: Shade,
  layers: DotLayer[],
  motion = 0,
) {
  const r = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Sphere fill: Gradients/linear-globe-sphere
  const k = size / 640;
  const gradient = ctx.createLinearGradient(103 * k, 73 * k, 635 * k, 455 * k);
  gradient.addColorStop(0, "rgba(217,217,217,0.1)");
  gradient.addColorStop(0.6, "rgba(217,217,217,0.1)");
  gradient.addColorStop(1, "rgba(149,87,242,0.5)");
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.save();
  ctx.clip();

  // A selected country fades the region shading out so only it stays dark.
  const countryFocus = Math.max(...shade.country);
  const darkness = (region: number, country: number) =>
    Math.max(shade.region[region] * (1 - countryFocus), shade.country[country] ?? 0);

  const projection = createProjection(center, size);
  const dotR = DOT_RADIUS * size;
  // Group dots that share a colour and opacity so each group is one fill.
  const groups = new Map<string, { path: Path2D; darkness: number; alpha: number }>();
  for (const layer of layers) {
    if (layer.alpha <= 0.001) continue;
    const dots = DOTS[layer.view];
    for (let i = 0; i < dots.length; i += 4) {
      const point: LonLat = [dots[i], dots[i + 1]];
      const facing = Math.cos(geoDistance(point, center)); // 1 at the centre, 0 at the edge
      if (facing <= 0) continue;
      const xy = projection(point);
      if (!xy) continue;
      const alphaStep = Math.round(layer.alpha * edgeFade(facing, motion) * ALPHA_STEPS);
      if (alphaStep === 0) continue;
      const region = dots[i + 2];
      const country = dots[i + 3];
      const key = `${region}-${country}-${alphaStep}`;
      let group = groups.get(key);
      if (!group) {
        group = { path: new Path2D(), darkness: darkness(region, country), alpha: alphaStep / ALPHA_STEPS };
        groups.set(key, group);
      }
      group.path.moveTo(xy[0] + dotR, xy[1]);
      group.path.arc(xy[0], xy[1], dotR, 0, Math.PI * 2);
    }
  }
  for (const { path, darkness, alpha } of groups.values()) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = mix(DOT_COLOR, DOT_COLOR_FOCUS, darkness);
    ctx.fill(path);
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}
