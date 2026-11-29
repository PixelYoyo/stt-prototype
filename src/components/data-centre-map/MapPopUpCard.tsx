"use client";

import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CountryCard } from "./data";

type Placement = { style: React.CSSProperties; origin: string };

type Props = {
  title: string;
  card: CountryCard;
  style: React.CSSProperties;
  transformOrigin: string;
  /** Where to go instead if the card would run off the bottom of the screen (mobile/tablet). */
  above?: Placement;
  reducedMotion: boolean;
  onClose: () => void;
};

/** Space to keep between the card and the edges of the screen. */
const SCREEN_MARGIN = 16;

/** Figma `_Map pop up card`: desktop and mobile variants via the lg breakpoint. */
export function MapPopUpCard({ title, card, style, transformOrigin, above, reducedMotion, onClose }: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [flipped, setFlipped] = useState(false);

  // Keep the card fully on screen: below the pin if it fits, otherwise above
  // it, otherwise scroll the page just enough to show it. Runs before the
  // first paint, so the card never appears in the wrong place.
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el || !above) return;
    const box = el.getBoundingClientRect();
    const screenBottom = (window.visualViewport?.height ?? window.innerHeight) - SCREEN_MARGIN;
    if (box.bottom <= screenBottom) return;
    // Where the card's top would be on screen if placed above the pin.
    const stage = el.offsetParent as HTMLElement;
    const stageBottom = stage.getBoundingClientRect().top + stage.offsetHeight;
    const aboveTop = stageBottom - Number(above.style.bottom) - box.height;
    if (aboveTop >= SCREEN_MARGIN) {
      setFlipped(true);
      return;
    }
    window.scrollBy({ top: box.bottom - screenBottom, behavior: reducedMotion ? "auto" : "smooth" });
  }, [above, reducedMotion]);

  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);

  const placement = flipped && above ? above : { style, origin: transformOrigin };

  return (
    <motion.div
      ref={cardRef}
      role="dialog"
      aria-label={title}
      className={[
        "absolute z-50 flex flex-col items-end gap-10 bg-white/90 shadow-md",
        "rounded-xl px-4 pt-4 pb-6",
        "lg:w-[402px] lg:rounded-[20px] lg:px-5",
      ].join(" ")}
      style={{ ...placement.style, transformOrigin: placement.origin }}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: flipped ? -4 : 4 }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="flex w-full flex-col gap-4 lg:gap-5">
        <div className="flex w-full flex-col gap-1 lg:gap-2">
          <div className="flex w-full items-center gap-2">
            <h3 className="min-w-0 flex-1 text-display-sm text-text-primary lg:text-display-md">{title}</h3>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="relative size-6 shrink-0 cursor-pointer rounded-md outline-none before:absolute before:-inset-2.5 focus-visible:shadow-focus"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- static SVG icon */}
              <img src="/map/x-close.svg" width={24} height={24} alt="" className="absolute inset-0" />
            </button>
          </div>
          <p className="text-sm text-text-secondary lg:text-md">{card.description}</p>
        </div>
        <ul className="flex w-full flex-wrap gap-2">
          {card.badges.map((badge) => (
            <li
              key={badge}
              className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-label-sm whitespace-nowrap text-slate-700 uppercase lg:p-3"
            >
              <span className="block [text-box:trim-both_cap_alphabetic]">{badge}</span>
            </li>
          ))}
        </ul>
      </div>
      {/* PLACEHOLDER: no destination in the design yet. */}
      <a
        href="#data-centres"
        className="flex h-12 w-full items-center justify-center rounded-[10px] bg-brand-solid px-7 text-button-lg text-white uppercase outline-none transition-[filter] hover:brightness-95 active:brightness-90 focus-visible:shadow-focus lg:w-auto"
      >
        <span className="[text-box:trim-both_cap_alphabetic]">View data centres</span>
      </a>
    </motion.div>
  );
}
