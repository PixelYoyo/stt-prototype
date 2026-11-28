# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

- `npm run dev` — start the dev server (Turbopack). Defaults to port 3000 but moves to the next free port if 3000 is taken, so check the startup output for the actual URL.
- `npm run build` — production build; also the fastest way to catch type errors across the app.
- `npm run lint` — ESLint (flat config in `eslint.config.mjs`, using `eslint-config-next`).
- `npx tsc --noEmit` — type-check without building.

No test framework is set up yet.

## Stack and configuration

- Next.js 16 App Router with React 19 and TypeScript (strict). Source lives in `src/`, and the `@/*` import alias maps to `src/*`.
- **Next.js 16 differs from older versions.** Read the guide that applies in `node_modules/next/dist/docs/` before using Next.js APIs (see AGENTS.md above).
- `next.config.ts` turns on `cacheComponents` (Cache Components / Partial Prerendering) and `partialPrefetching`. Data fetching and caching follow the `"use cache"` model, not the older `fetch` cache options or `export const dynamic`.
- Tailwind CSS v4 is compiled through the `@tailwindcss/turbopack` loader set up in `next.config.ts`. There is no `tailwind.config.*` or PostCSS config. Theme tokens are defined with `@theme inline` in `src/app/globals.css`, where CSS variables drive light and dark mode through `prefers-color-scheme`.
- The root layout loads Geist Sans and Geist Mono through `next/font/google`. Their CSS variables feed `--font-sans` and `--font-mono` in the Tailwind theme.
- Route props use Next's global generated types (for example `LayoutProps<"/">` in `src/app/layout.tsx`), which are typed against the actual routes.
