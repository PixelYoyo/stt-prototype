export type PinBox = {
  /** Where the pin points to on the map. */
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  /** Distance from the pill's left edge to the centre of its icon. */
  iconX: number;
};

export type PlacedPin = {
  /** Top-left of the pill. */
  x: number;
  y: number;
  /** Centre of the icon, which sits on the anchor unless the pin was moved. */
  iconCenterX: number;
  iconCenterY: number;
  displaced: boolean;
};

const GAP = 6; // minimum space between pins, so each stays individually tappable

/**
 * Place pins so none overlap. Each pin starts with its icon on its anchor;
 * overlapping pairs are pushed apart along the axis where they overlap
 * least, and every pin is kept inside the bounds. Deterministic, so the
 * same view always lays out the same way.
 */
export function layoutPins(pins: PinBox[], bounds: { width: number; height: number }): PlacedPin[] {
  const rects = pins.map((p) => ({ x: p.anchorX - p.iconX, y: p.anchorY - p.height / 2, w: p.width, h: p.height }));

  const clamp = (r: (typeof rects)[number]) => {
    r.x = Math.min(Math.max(r.x, 0), bounds.width - r.w);
    r.y = Math.min(Math.max(r.y, 0), bounds.height - r.h);
  };
  rects.forEach(clamp);

  for (let iteration = 0; iteration < 300; iteration++) {
    let moved = false;
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const dx = b.x + b.w / 2 - (a.x + a.w / 2);
        const dy = b.y + b.h / 2 - (a.y + a.h / 2);
        const overlapX = (a.w + b.w) / 2 + GAP - Math.abs(dx);
        const overlapY = (a.h + b.h) / 2 + GAP - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;
        moved = true;
        // Push apart in the same direction the places lie on the map, so
        // a pin for somewhere further north always stays above.
        const anchorDx = pins[j].anchorX - pins[i].anchorX;
        const anchorDy = pins[j].anchorY - pins[i].anchorY;
        const dirX = Math.sign(anchorDx || dx || 1);
        const dirY = Math.sign(anchorDy || dy || 1);
        // Push along the axis that needs the smaller move. Pills are wide,
        // so this usually stacks them vertically, which reads naturally.
        if (overlapY <= overlapX) {
          const push = (overlapY / 2 + 0.1) * dirY;
          a.y -= push;
          b.y += push;
        } else {
          const push = (overlapX / 2 + 0.1) * dirX;
          a.x -= push;
          b.x += push;
        }
        clamp(a);
        clamp(b);
      }
    }
    if (!moved) break;
  }

  return rects.map((r, i) => {
    const iconCenterX = r.x + pins[i].iconX;
    const iconCenterY = r.y + r.h / 2;
    const displaced = Math.hypot(iconCenterX - pins[i].anchorX, iconCenterY - pins[i].anchorY) > 3;
    return { x: r.x, y: r.y, iconCenterX, iconCenterY, displaced };
  });
}
