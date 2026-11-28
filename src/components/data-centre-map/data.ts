import globeViews from "./globe-views.json";

export type ViewId = "global" | "apac" | "emea";
export type RegionId = Exclude<ViewId, "global">;
export type LonLat = [lon: number, lat: number];

export type Pin = {
  id: string;
  /** Short code shown on the pin, e.g. "SIN". */
  label: string;
  /** Full name for screen readers and the pop-up card. */
  name: string;
  coordinates: LonLat;
} & (
  | { kind: "region"; region: RegionId }
  | { kind: "country"; card: CountryCard }
);

export type CountryCard = {
  description: string;
  badges: string[];
};

export type MapView = {
  id: ViewId;
  /** The point at the centre of the globe in this view. */
  center: LonLat;
  /** Dots in this region are shaded darker (0 = none). */
  highlight: 0 | 1 | 2;
  pins: Pin[];
};

// PLACEHOLDER CONTENT: the Figma file only has lorem ipsum and example
// figures for the pop-up cards. Replace with real copy and numbers.
const placeholderCard: CountryCard = {
  description:
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nunc vulputate libero et velit interdum, ac aliquet odio mattis.",
  badges: ["6 · Data centres", "44 MW · IT load"],
};

function country(id: string, label: string, name: string, coordinates: LonLat): Pin {
  return { id, label, name, coordinates, kind: "country", card: placeholderCard };
}

// Globe centres (in globe-views.json, shared with the dots script) were
// fitted to the Figma globe artwork, so each view matches the design.
// Pin positions are real-world coordinates.
const centre = (id: ViewId) => globeViews[id].center as LonLat;

export const VIEWS: Record<ViewId, MapView> = {
  global: {
    id: "global",
    center: centre("global"),
    highlight: 0,
    pins: [
      { id: "emea", label: "EMEA", name: "Europe, Middle East and Africa", coordinates: [15.21, 29.97], kind: "region", region: "emea" },
      { id: "apac", label: "APAC", name: "Asia Pacific", coordinates: [99.85, 20.06], kind: "region", region: "apac" },
    ],
  },
  apac: {
    id: "apac",
    center: centre("apac"),
    highlight: 1,
    pins: [
      country("india", "IND", "India", [72.88, 19.08]),
      country("thailand", "THA", "Thailand", [100.5, 13.75]),
      country("vietnam", "VIE", "Vietnam", [106.7, 10.8]),
      country("malaysia", "MAL", "Malaysia", [101.69, 3.14]),
      country("singapore", "SIN", "Singapore", [103.82, 1.35]),
      country("indonesia", "IDN", "Indonesia", [106.85, -6.2]),
      country("philippines", "PHI", "Philippines", [121.0, 14.6]),
      country("south-korea", "KOR", "South Korea", [127.0, 37.55]),
      country("japan", "JAP", "Japan", [139.7, 35.7]),
    ],
  },
  emea: {
    id: "emea",
    center: centre("emea"),
    highlight: 2,
    pins: [
      country("united-kingdom", "UK", "United Kingdom", [-0.13, 51.5]),
      country("germany", "GER", "Germany", [13.4, 52.52]),
    ],
  },
};

export const REGION_LABEL: Record<RegionId, string> = { apac: "APAC", emea: "EMEA" };
export const OTHER_REGION: Record<RegionId, RegionId> = { apac: "emea", emea: "apac" };
