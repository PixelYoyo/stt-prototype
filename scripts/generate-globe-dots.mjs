// Generates the dotted-globe data used by the data centre map.
//
// Figma draws the globe as a flat, even grid of dots (a square grid tilted
// 30°, 11.294px apart on a 640px globe, centred on the globe) with land
// deciding which dots show. That keeps the spacing even right to the edge.
//
// To get the same look while still rotating the globe, each view gets its
// own set of dots: we lay Figma's grid over the globe as seen in that view,
// find the place on Earth under each grid point, and keep the ones on land.
// Those dots are fixed to the globe, so they turn with it, and when the
// globe comes to rest on the view they sit exactly on the even grid.
//
// Each dot is tagged with its region and (for countries with pins) its
// country, so the map can shade them darker.
// Output: { countries, views: { [view]: [lon, lat, region, country, …] } }
//
// Run with: node scripts/generate-globe-dots.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoBounds, geoCentroid, geoContains, geoOrthographic } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const load = (name) => JSON.parse(readFileSync(require.resolve(`world-atlas/${name}`), "utf8"));
const VIEWS = JSON.parse(readFileSync(new URL("../src/components/data-centre-map/globe-views.json", import.meta.url), "utf8"));

const landTopo = load("land-50m.json");
const land = feature(landTopo, landTopo.objects.land);
const countriesTopo = load("countries-50m.json");
const countries = feature(countriesTopo, countriesTopo.objects.countries).features.map((f) => ({
  name: f.properties.name,
  feature: f,
  bounds: geoBounds(f),
}));

// Countries with data centre pins (names match world-atlas and data.ts).
const FOCUS_COUNTRIES = [...new Set(Object.values(VIEWS).flatMap((v) => v.countries))];

// Matches the darker dots in the Figma APAC view.
const APAC = new Set([
  "Afghanistan", "Pakistan", "India", "China", "Nepal", "Bhutan", "Bangladesh", "Sri Lanka", "Maldives",
  "Myanmar", "Thailand", "Laos", "Vietnam", "Cambodia", "Malaysia", "Indonesia", "Philippines", "Singapore",
  "Brunei", "Timor-Leste", "Papua New Guinea", "Australia", "New Zealand", "Japan", "South Korea",
  "North Korea", "Mongolia", "Taiwan", "Kazakhstan", "Uzbekistan", "Turkmenistan", "Tajikistan",
  "Kyrgyzstan", "Fiji", "Solomon Is.", "Vanuatu", "New Caledonia",
]);
// EMEA is Europe, the Middle East and Africa. The Americas, Greenland and
// Antarctica belong to neither region.
const NEITHER = new Set(["Greenland", "Antarctica", "Fr. S. Antarctic Lands"]);

function inBounds([[w, s], [e, n]], [lon, lat]) {
  if (lat < s || lat > n) return false;
  return w <= e ? lon >= w && lon <= e : lon >= w || lon <= e; // antimeridian
}

function regionOfCountry(name, point) {
  if (!name) return 0;
  if (APAC.has(name)) return 1;
  if (NEITHER.has(name) || point[0] < -30) return 0;
  return 2;
}

function classify(point) {
  const c = countries.find((c) => inBounds(c.bounds, point) && geoContains(c.feature, point));
  return { region: regionOfCountry(c?.name, point), country: FOCUS_COUNTRIES.indexOf(c?.name) + 1 };
}

// Figma's grid, in a 640px globe.
const R = 320;
const A = [9.781, 5.6471];
const B = [-5.6471, 9.781];

const out = { countries: FOCUS_COUNTRIES, views: {} };
for (const [id, view] of Object.entries(VIEWS)) {
  const projection = geoOrthographic().rotate([-view.center[0], -view.center[1], 0]).scale(R).translate([R, R]);
  const dots = [];
  for (let i = -30; i <= 30; i++) {
    for (let j = -30; j <= 30; j++) {
      const x = R + i * A[0] + j * B[0];
      const y = R + i * A[1] + j * B[1];
      if (Math.hypot(x - R, y - R) > R) continue;
      const point = projection.invert([x, y]);
      if (!point || !geoContains(land, point)) continue;
      const { region, country } = classify(point);
      dots.push(+point[0].toFixed(3), +point[1].toFixed(3), region, country);
    }
  }
  // Countries too small to catch a grid dot (e.g. Singapore) get one at their centre.
  for (const name of view.countries) {
    const index = FOCUS_COUNTRIES.indexOf(name) + 1;
    if (dots.some((v, k) => k % 4 === 3 && v === index)) continue;
    const [lon, lat] = geoCentroid(countries.find((c) => c.name === name).feature);
    dots.push(+lon.toFixed(3), +lat.toFixed(3), regionOfCountry(name, [lon, lat]), index);
    console.log(`${id}: added a centre dot for ${name}`);
  }
  out.views[id] = dots;
  console.log(`${id}: ${dots.length / 4} dots`);
}

const file = new URL("../src/components/data-centre-map/globe-dots.json", import.meta.url);
writeFileSync(file, JSON.stringify(out));
console.log(`Wrote ${decodeURIComponent(file.pathname)}`);
