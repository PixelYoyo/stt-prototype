"use client";

import { motion } from "motion/react";
import type { Pin } from "./data";
import type { PlacedPin } from "./pin-layout";

/** Pill geometry per breakpoint, matching the Figma `_Map pin` component. */
export const PIN_METRICS = {
  // Desktop: 36px circle, label only on hover/focus.
  desktop: { height: 36, iconX: 18, width: () => 36 },
  // Mobile/tablet: 24px pill, label always visible.
  compact: { height: 24, iconX: 12, width: (labelWidth: number) => 8 + 8 + 4 + labelWidth + 8 },
};

/** Delay between consecutive pins appearing or disappearing. */
export const STAGGER = 0.04;
/** Grow out of the anchor with a slight overshoot… */
export const PIN_ENTER = { duration: 0.34, ease: "backOut" } as const;
/** …and its exact reverse: a slight swell, then collapse into the anchor. */
export const PIN_EXIT = { duration: 0.26, ease: "backIn" } as const;

type Props = {
  pin: Pin;
  placed: PlacedPin;
  iconX: number;
  selected: boolean;
  /** Hidden pins shrink into their anchor; showing pins grow back out. */
  visible: boolean;
  delay: number;
  reducedMotion: boolean;
  onSelect: (pin: Pin, element: HTMLButtonElement) => void;
};

export function MapPin({ pin, placed, iconX, selected, visible, delay, reducedMotion, onSelect }: Props) {
  const isRegion = pin.kind === "region";
  return (
    <motion.div
      data-pin-id={pin.id}
      className="absolute z-10 hover:z-20 focus-within:z-20"
      style={{ left: placed.x, top: placed.y, transformOrigin: `${iconX}px 50%` }}
      inert={!visible}
      aria-hidden={!visible}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0 }}
      animate={visible ? { opacity: 1, scale: 1 } : reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0 }}
      transition={
        reducedMotion
          ? { duration: 0.15 }
          : visible
            ? { ...PIN_ENTER, delay, opacity: { duration: 0.1, delay } }
            : { ...PIN_EXIT, delay, opacity: { duration: 0.08, delay: delay + PIN_EXIT.duration - 0.08 } }
      }
    >
      <button
        type="button"
        data-pin-button={pin.id}
        onClick={(e) => onSelect(pin, e.currentTarget)}
        aria-label={isRegion ? `${pin.name} (${pin.label}): show data centres` : `${pin.name}: show details`}
        aria-expanded={isRegion ? undefined : selected}
        className={[
          "group flex cursor-pointer items-center rounded-[20px] text-white outline-none",
          "transition-[background-color,box-shadow] duration-200 ease-out",
          "h-6 px-2 lg:h-9 lg:px-3",
          "focus-visible:shadow-focus",
          selected
            ? "bg-brand-section shadow-sm"
            : "bg-brand-primary shadow-sm hover:bg-brand-primary-alt hover:shadow-md active:bg-brand-primary-alt focus-visible:bg-brand-primary-alt",
        ].join(" ")}
      >
        <PinIcon selected={selected} />
        <span
          className={[
            "grid transition-[grid-template-columns] duration-200 ease-out",
            "grid-cols-[1fr]",
            selected
              ? "lg:grid-cols-[0fr]"
              : "lg:grid-cols-[0fr] lg:group-hover:grid-cols-[1fr] lg:group-focus-visible:grid-cols-[1fr]",
          ].join(" ")}
        >
          <span className="overflow-hidden">
            <span className="block whitespace-nowrap pl-1 text-xs font-medium lg:pl-2 lg:text-sm">{pin.label}</span>
          </span>
        </span>
      </button>
    </motion.div>
  );
}

/** Ring icon at rest; filled circle on hover/press/focus (Figma `placeholder` → `circle`). */
function PinIcon({ selected }: { selected: boolean }) {
  const swap = selected
    ? ["opacity-100", "opacity-0"]
    : [
        "opacity-100 group-hover:opacity-0 group-active:opacity-0 group-focus-visible:opacity-0",
        "opacity-0 group-hover:opacity-100 group-active:opacity-100 group-focus-visible:opacity-100",
      ];
  return (
    <span className="relative size-2 shrink-0 lg:size-3" aria-hidden>
      {/* eslint-disable @next/next/no-img-element -- tiny static SVG icons */}
      <img src="/map/placeholder-sm.svg" width={8} height={8} alt="" className={`absolute inset-0 transition-opacity duration-200 lg:hidden ${swap[0]}`} />
      <img src="/map/circle-sm.svg" width={8} height={8} alt="" className={`absolute inset-0 transition-opacity duration-200 lg:hidden ${swap[1]}`} />
      <img src="/map/placeholder.svg" width={12} height={12} alt="" className={`absolute inset-0 hidden transition-opacity duration-200 lg:block ${swap[0]}`} />
      <img src="/map/circle.svg" width={12} height={12} alt="" className={`absolute inset-0 hidden transition-opacity duration-200 lg:block ${swap[1]}`} />
      {/* eslint-enable @next/next/no-img-element */}
    </span>
  );
}
