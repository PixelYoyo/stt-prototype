"use client";

import { geoDistance, geoInterpolate } from "d3-geo";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { OTHER_REGION, REGION_LABEL, VIEWS, type LonLat, type Pin, type RegionId, type ViewId } from "./data";
import { DOT_COUNTRIES, createProjection, drawGlobe, emptyShade, type DotLayer } from "./globe";
import { MapPin, PIN_EXIT, PIN_METRICS, STAGGER } from "./MapPin";
import { MapPopUpCard } from "./MapPopUpCard";
import { layoutPins } from "./pin-layout";

/* ── Motion ──────────────────────────────────────────────────────────────
 * Pins appear and disappear with one pair of animations (see MapPin):
 * they shrink into their anchor (backIn: a slight swell, then collapse),
 * staggered from the farthest pin towards a focus point, and grow back out
 * (backOut, the exact reverse) staggered from the focus point outwards.
 *
 * Changing region: all pins shrink towards the tapped pin → the globe's
 * centre travels the great circle to the new region (ease-in-out) while the
 * region's dots darken → the new pins grow from the centre of the view.
 * Each view has its own dot set that sits on Figma's even grid at rest;
 * while turning, the old view's dots crossfade into the new view's.
 *
 * Selecting a country: the other pins shrink towards it while only that
 * country's dots darken; closing the card reverses both.
 */
const ROTATE_EASE = [0.5, 0, 0.15, 1] as const;
const rotateDuration = (degrees: number) => 0.75 + (degrees / 180) * 0.7;
const SHADE_TRANSITION = { duration: 0.45, ease: [0.2, 0, 0, 1] } as const;
const smoothstep = (a: number, b: number, t: number) => {
  const x = Math.min(Math.max((t - a) / (b - a), 0), 1);
  return x * x * (3 - 2 * x);
};

const REGION_SHADE: Record<ViewId, number[]> = {
  global: [0, 0, 0],
  apac: [0, 1, 0],
  emea: [0, 0, 1],
};

const CARD_GAP = 24;
const DESKTOP_CARD_WIDTH = 402;
const COMPACT_CARD_MAX_WIDTH = 343;
/** Distance from the pin's centre to the card on mobile/tablet. */
const COMPACT_CARD_GAP = 20;

type Point = { x: number; y: number };
type Selection = {
  pin: Extract<Pin, { kind: "country" }>;
  point: Point;
  style: React.CSSProperties;
  origin: string;
  /** Mobile/tablet: where the card goes instead if it doesn't fit on screen below the pin. */
  above?: { style: React.CSSProperties; origin: string };
  /** The layout the card was placed for; a resize invalidates it. */
  layoutKey: string;
};

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export function DataCentreMap() {
  const reducedMotion = useReducedMotion() ?? false;
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const fontsReady = useFontsReady();

  const [view, setView] = useState<ViewId>("global"); // where the globe is heading
  const [pinsView, setPinsView] = useState<ViewId | null>("global"); // whose pins are on screen
  const [openCard, setSelection] = useState<Selection | null>(null);
  /** Set while all pins shrink away before the globe turns. */
  const [leavingTowards, setLeavingTowards] = useState<Point | null>(null);
  /** Pins regrow outwards from here after a card closes. */
  const [lastFocus, setLastFocus] = useState<Point | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementWidth(stageRef);
  const center = useRef<LonLat>(VIEWS.global.center);
  const shade = useRef(emptyShade());
  const dotLayers = useRef<DotLayer[]>([{ view: "global", alpha: 1 }]);
  const restingView = useRef<ViewId>("global");
  const motionAmount = useRef(0);
  const busy = useRef(false);
  const lastPinButton = useRef<HTMLButtonElement | null>(null);

  // ── Globe drawing ──
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGlobe(ctx, size, center.current, shade.current, dotLayers.current, motionAmount.current);
  }, [size]);

  useLayoutEffect(draw, [draw]);

  // ── Pin layout (no overlaps) ──
  const pins = useMemo(() => {
    if (!pinsView || !size || !fontsReady) return null;
    const metrics = isDesktop ? PIN_METRICS.desktop : PIN_METRICS.compact;
    const projection = createProjection(VIEWS[pinsView].center, size);
    const list = VIEWS[pinsView].pins;
    const boxes = list.map((pin) => {
      const [anchorX, anchorY] = projection(pin.coordinates) ?? [0, 0];
      return { anchorX, anchorY, height: metrics.height, iconX: metrics.iconX, width: metrics.width(measureLabel(pin.label)) };
    });
    const placed = layoutPins(boxes, { width: size, height: size });
    return list.map((pin, i) => ({ pin, box: boxes[i], placed: placed[i], iconX: metrics.iconX }));
  }, [pinsView, size, isDesktop, fontsReady]);

  // A card placed for a different layout (after a resize) is closed.
  const layoutKey = `${size}-${isDesktop}`;
  const selection = openCard?.layoutKey === layoutKey ? openCard : null;

  // Which pins show, and the stagger delay for each one's show/hide.
  const pinStates = useMemo(() => {
    if (!pins) return null;
    const focus = leavingTowards ?? selection?.point ?? lastFocus ?? { x: size / 2, y: size / 2 };
    const visible = (id: string) => !leavingTowards && (!selection || selection.pin.id === id);
    const nearestFirst = [...pins].sort(
      (a, b) =>
        Math.hypot(a.placed.iconCenterX - focus.x, a.placed.iconCenterY - focus.y) -
        Math.hypot(b.placed.iconCenterX - focus.x, b.placed.iconCenterY - focus.y),
    );
    const rank = new Map(nearestFirst.map((p, i) => [p.pin.id, i]));
    return new Map(
      pins.map(({ pin }) => {
        const r = rank.get(pin.id)!;
        const show = visible(pin.id);
        // Showing: nearest first. Hiding: farthest first, converging on the focus.
        return [pin.id, { visible: show, delay: show ? 0.05 + r * STAGGER : (pins.length - 1 - r) * STAGGER }];
      }),
    );
  }, [pins, leavingTowards, selection, lastFocus, size]);

  // ── Selected country: only its dots are dark ──
  const selectedCountry = selection ? DOT_COUNTRIES.indexOf(selection.pin.name) + 1 : 0;
  useEffect(() => {
    const from = shade.current.country.slice();
    const to = from.map((_, i) => (i > 0 && i === selectedCountry ? 1 : 0));
    if (from.every((v, i) => v === to[i])) return;
    const controls = animate(0, 1, {
      ...(reducedMotion ? { duration: 0.15 } : SHADE_TRANSITION),
      onUpdate: (t) => {
        shade.current = { ...shade.current, country: from.map((v, i) => v + (to[i] - v) * t) };
        draw();
      },
    });
    return () => controls.stop();
  }, [selectedCountry, draw, reducedMotion]);

  // ── Transition between views ──
  const goTo = useCallback(
    async (target: ViewId, origin?: Point) => {
      if (busy.current || !size || !pins) return;
      busy.current = true;
      setView(target);
      setAnnouncement("");

      // 1. Shrink all pins towards the tapped pin (and close any card).
      setSelection(null);
      setLeavingTowards(origin ?? { x: size / 2, y: size / 2 });
      await sleep(reducedMotion ? 0.15 : (pins.length - 1) * STAGGER + PIN_EXIT.duration);
      setPinsView(null);
      setLeavingTowards(null);
      setLastFocus(null);

      // 2. Rotate the globe.
      const start = center.current;
      const end = VIEWS[target].center;
      const startShade = shade.current.region;
      const endShade = REGION_SHADE[target];
      const from = restingView.current;
      const toFrame = (t: number) => {
        center.current = geoInterpolate(start, end)(t);
        // Crossfade from the old view's dots to the new view's, which land on
        // the even grid as the globe settles. Kept short so the two sets are
        // rarely both visible, and the edge is softened while turning.
        dotLayers.current =
          t >= 1 || from === target
            ? [{ view: target, alpha: 1 }]
            : [
                { view: from, alpha: 1 - smoothstep(0.3, 0.55, t) },
                { view: target, alpha: smoothstep(0.45, 0.7, t) },
              ];
        motionAmount.current = t >= 1 ? 0 : Math.sin(Math.PI * t);
        shade.current = { ...shade.current, region: startShade.map((v, i) => v + (endShade[i] - v) * t) };
        draw();
      };
      if (reducedMotion) {
        const canvas = canvasRef.current!;
        await animate(canvas, { opacity: 0 }, { duration: 0.15 });
        toFrame(1);
        await animate(canvas, { opacity: 1 }, { duration: 0.2 });
      } else {
        const degrees = (geoDistance(start, end) * 180) / Math.PI;
        await animate(0, 1, { duration: rotateDuration(degrees), ease: ROTATE_EASE, onUpdate: toFrame });
        toFrame(1);
      }
      restingView.current = target;

      // 3. Grow the new pins (they animate in on mount, from the centre outwards).
      setPinsView(target);
      setAnnouncement(`Showing data centres in ${target === "global" ? "all regions" : VIEWS[target].pins.map((p) => p.name).join(", ")}`);
      busy.current = false;
    },
    [draw, pins, reducedMotion, size],
  );

  // ── Pin and card interaction ──
  const onSelectPin = useCallback(
    (pin: Pin, element: HTMLButtonElement) => {
      if (busy.current || !pins) return;
      const entry = pins.find((p) => p.pin.id === pin.id)!;
      const point = { x: entry.placed.iconCenterX, y: entry.placed.iconCenterY };
      if (pin.kind === "region") {
        goTo(pin.region, point);
        return;
      }
      if (selection?.pin.id === pin.id) {
        setSelection(null);
        return;
      }
      lastPinButton.current = element;
      setLastFocus(point);
      setSelection({ pin, point, layoutKey, ...placeCard(point.x, point.y, size, isDesktop, stageRef.current!) });
    },
    [goTo, isDesktop, layoutKey, pins, selection, size],
  );

  const closeCard = useCallback(() => {
    setSelection(null);
    lastPinButton.current?.focus({ preventScroll: true });
  }, []);

  const region: RegionId | null = view === "global" ? null : view;

  return (
    <section id="data-centres" className="flex justify-center bg-bg-primary px-4 py-8 md:px-6 md:py-12 lg:px-20 lg:py-16">
      <div className="flex w-full max-w-[1280px] flex-col items-center gap-[72px] lg:flex-row lg:justify-between lg:gap-0">
        {/* Sidebar */}
        <div className="relative flex w-full max-w-[768px] flex-col gap-6 lg:max-w-[480px] lg:min-w-0 lg:flex-1 lg:gap-12 lg:pr-8">
          <div className="flex flex-col gap-4 lg:gap-6">
            <h2 className="text-display-md text-text-primary lg:text-display-lg">Data centres</h2>
            <div className="flex flex-col gap-2.5 text-sm text-text-secondary lg:gap-[18px] lg:text-xl">
              <p>Leverage our fast-growing data centre platform for access and scale in key mature and emerging markets.</p>
              <p>
                Norem ipsum dolor sit amet, consectetur adipiscing elit. Nunc vulputate libero et velit interdum, ac aliquet
                odio mattis. Class aptent taciti sociosqu ad litora torquent per conubia nostra, per inceptos himenaeos.
              </p>
            </div>
          </div>
          <dl className="flex gap-3 lg:flex-col lg:gap-6">
            <Stat value="66.2%" label={["Carbon intensity", "(from 2021 baseline)"]} />
            <Stat value="22.9%" label={["Carbon footprint", "(from 2023)"]} />
          </dl>
          <AnimatePresence>
            {region && (
              <motion.button
                key="region-switch"
                type="button"
                onClick={() => goTo(OTHER_REGION[region])}
                aria-label={`Show ${REGION_LABEL[OTHER_REGION[region]]} data centres`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
                className={[
                  "absolute z-40 flex h-10 cursor-pointer items-center justify-center rounded-[10px] border-gradient-brand px-7 outline-none",
                  "text-button-lg text-text-brand uppercase transition-colors hover:bg-brand-primary/10 focus-visible:shadow-focus",
                  "-bottom-14 left-0 lg:bottom-auto lg:left-auto",
                  "lg:top-2 lg:-right-[108px] lg:h-12",
                ].join(" ")}
              >
                <motion.span key={region} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="[text-box:trim-both_cap_alphabetic]">
                  {REGION_LABEL[OTHER_REGION[region]]}
                </motion.span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Map */}
        <div className="w-full max-w-[560px] lg:max-w-[640px] lg:min-w-0 lg:flex-1">
          <div
            ref={stageRef}
            className="relative aspect-square w-full"
            onPointerDown={(e) => {
              if (selection && !(e.target as HTMLElement).closest("button, a, [role=dialog]")) setSelection(null);
            }}
          >
            <canvas ref={canvasRef} aria-hidden className="absolute inset-0 size-full" />

            {pins && (
              <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
                {pins
                  .filter(({ placed }) => placed.displaced)
                  .map(({ pin, box, placed }) => {
                    const state = pinStates!.get(pin.id)!;
                    return (
                      <motion.g
                        key={`${pinsView}-${pin.id}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: state.visible ? 1 : 0 }}
                        transition={{ duration: state.visible ? 0.3 : 0.15, delay: reducedMotion ? 0 : state.delay + (state.visible ? 0.1 : 0) }}
                      >
                        <line
                          x1={box.anchorX}
                          y1={box.anchorY}
                          x2={placed.iconCenterX}
                          y2={placed.iconCenterY}
                          className="stroke-brand-primary"
                          strokeWidth={1}
                        />
                        <circle cx={box.anchorX} cy={box.anchorY} r={2.5} className="fill-brand-primary" />
                      </motion.g>
                    );
                  })}
              </svg>
            )}

            {pins?.map(({ pin, placed, iconX }) => {
              const state = pinStates!.get(pin.id)!;
              return (
                <MapPin
                  key={`${pinsView}-${pin.id}`}
                  pin={pin}
                  placed={placed}
                  iconX={iconX}
                  selected={selection?.pin.id === pin.id}
                  visible={state.visible}
                  delay={state.delay}
                  reducedMotion={reducedMotion}
                  onSelect={onSelectPin}
                />
              );
            })}

            <AnimatePresence>
              {selection && (
                <MapPopUpCard
                  key={selection.pin.id}
                  title={selection.pin.name}
                  card={selection.pin.card}
                  style={selection.style}
                  transformOrigin={selection.origin}
                  above={selection.above}
                  reducedMotion={reducedMotion}
                  onClose={closeCard}
                />
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}

function Stat({ value, label }: { value: string; label: [string, string] }) {
  return (
    <div className="flex min-w-0 flex-1 gap-1 border-t border-border-secondary pt-4 lg:gap-2 lg:pt-6">
      <div className="py-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG icon */}
        <img src="/map/arrow-down.svg" width={48} height={48} alt="Down" className="size-8 lg:size-12" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 lg:gap-1">
        <dt className="order-2 text-xs text-text-secondary lg:text-md">
          {label[0]} <br className="lg:hidden" />
          {label[1]}
        </dt>
        <dd className="order-1 text-display-md text-text-primary lg:text-display-lg">{value}</dd>
      </div>
    </div>
  );
}

/** Where the pop-up card goes, relative to the map, for a pin at (x, y). */
function placeCard(x: number, y: number, size: number, isDesktop: boolean, stage: HTMLElement) {
  if (isDesktop) {
    // Beside the pin; flip to the left if it would run off the screen.
    const stageLeft = stage.getBoundingClientRect().left;
    const fitsRight = stageLeft + x + CARD_GAP + DESKTOP_CARD_WIDTH <= window.innerWidth - 16;
    const top = Math.min(Math.max(y - 28, -24), size - 260);
    return fitsRight
      ? { style: { left: x + CARD_GAP, top }, origin: `0px ${y - top}px` }
      : { style: { left: x - CARD_GAP - DESKTOP_CARD_WIDTH, top }, origin: `100% ${y - top}px` };
  }
  // Below the pin, centred on it and kept within the map's width (as in the
  // Figma mobile/tablet examples). If that runs off the bottom of the screen,
  // the card moves above the pin instead (see MapPopUpCard).
  const width = Math.min(COMPACT_CARD_MAX_WIDTH, size);
  const left = Math.min(Math.max(x - width / 2, 0), size - width);
  return {
    style: { width, left, top: y + COMPACT_CARD_GAP },
    origin: `${x - left}px 0px`,
    above: { style: { width, left, bottom: size - (y - COMPACT_CARD_GAP) }, origin: `${x - left}px 100%` },
  };
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of a compact pin label (Text xs/Medium). */
function measureLabel(text: string) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 8;
  measureCtx.font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(measureCtx.measureText(text).width);
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function useElementWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function useFontsReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    document.fonts.ready.then(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, []);
  return ready;
}
