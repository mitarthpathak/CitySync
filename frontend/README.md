# CitySync frontend

Vite + React (plain JavaScript) app.

| Route         | Screen                                                                 |
| ------------- | ---------------------------------------------------------------------- |
| `/`           | Front page: a live dotted planet, how it works, and what the trust labels mean. |
| `/app`        | Global overview: "The world, in pulse." with the 3D globe (real day and night in Satellite), a tour of what matters now, filters and hotspots.             |
| `/app/local`  | Area pulse for any place: score and why, brief, official alerts, 48 h outlook, live map, possible links, feed. |

`/app` and `/app/local` are both rendered by one `AppShell`, which owns the state (place, open event, globe focus) and the dialogs, and hands them to `DesktopShell` or, up to 820px wide, `MobileShell`. Once the globe has been opened it stays mounted, paused, while My area is showing: starting three.js again is slow.

| Folder | What is in it |
| --- | --- |
| `src/app` | state, data hooks, globe, maps, charts and dialogs, used by both layouts |
| `src/scene` | the visual pieces both layouts are built from: sky, stars, pulse orb, bento tiles, tour |
| `src/desktop`, `src/mobile` | the two layouts |
| `src/landing` | the front page |

## Run

Requires Node 20.19 or newer (Vite 7).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm test           # unit tests, no network
npm run preview    # serve the production build
```

Both views read live events from the backend (`../server.js`, port 3000), so start that too (`npm start` in the project root). Without it, both still render and say that the server is not answering. After `npm run build` the backend also serves this app itself on port 3000.

## The desktop layout (`src/desktop`)

- **World** is always dark. The planet fills the screen, with filters on the left and "What matters now" on the right. Arrow keys step through those events, `Space` starts or pauses the tour, `F` is cinema mode (fullscreen, panels away, the event as a title; `F` or `Esc` leaves). Touching the globe stops the tour.
- **My area:** the sky over the place, the verdict and the pulse orb first; then the brief, tiles, outlook, possible links and the map with its feed. The light/dark switch is here.
- Styles are in `src/styles/desktop.css` (`dt-`), on top of the shared `mb-` classes. It is checked from 821 to 1920px wide; below 1021px the event list on the World screen is hidden and the buttons under the globe do its job.

## The front page (`src/landing`)

One page for all widths (`landing.css`, `ml-`). `DotGlobe` is a plain canvas, so there is no three.js here. Its captions and the "One glance" pulse are live readings; without a server they are left out, not made up.

## The phone layout (`src/mobile`)

Up to 820px wide, so upright tablets too. `useGlobalModel` and `useLocalModel` hold what both layouts need, so numbers cannot differ between them. Styles are in `src/styles/mobile.css`.

- **World:** a full-screen globe in space, and a sheet with three heights (`SnapSheet`). Swiping the event cards turns the globe to each event; "World tour" does it by itself until touched.
- **My area:** the background (`Sky`) is drawn from the sun's real position at that place (`lib/sky.js`) and the current weather code. `PulseOrb` shows the same score as desktop. Swipe left or right for the next saved place. The moving heartbeat line is decoration, not data.
- **Cost:** the 2 MB globe chunk loads only when World is opened. Canvases run at 20 to 40 frames a second, stop when out of view, and stay still with `prefers-reduced-motion`.
- **Installable:** `public/manifest.webmanifest` and the icons let a phone add CitySync to its home screen. There is no service worker: it shows live data, so it needs a connection.
- Vibration on taps works on Android only; iOS browsers have no such API.

## The globe (`GlobeView`)

`src/app/GlobeView.jsx` (plus `GlobeView.css`) is the 3D globe on `/app`, built on `react-globe.gl` and `three`. It is one self-contained component:

```jsx
<GlobeView onSelectEvent={(event) => setSelectedEvent(event)} theme="light" active />
```

| Prop            | What it does |
| --------------- | ------------ |
| `onSelectEvent` | Called with the clicked event, exactly the backend shape `{ id, type, title, lat, lng, timestamp, severity, source, isSimulated, raw }`. The globe also flies to the point. `AppShell` passes this straight to the shared `EventPanel`. |
| `theme`         | `"light"` or `"dark"`. Optional; defaults to the shared app theme. |
| `homeAltitude`, `focusAltitude`, `defaultMode` | Starting height, height after flying to an event, and the map style used until someone picks one. Both layouts set them. |
| `active`        | Default `true`. `AppShell` sets this to `false` while the Local view is showing, which pauses the render loop without unmounting. |

It fills its parent, so give the parent a size.

- **Day and night (`nightSide.js`), Satellite only:** the dark half is where it is night right now, computed from the date (`subsolarPoint` in `lib/sky.js`) and updated every minute. The city lights are taken from NASA's Black Marble composite (`public/textures/city-lights*.webp`); they show where lights normally are, not live data. The Normal map is evenly lit: shading a street map only hides its labels. `night: true` in `MODES` decides which style gets it, and the photo of the lights is not downloaded until then. On the way down the night thins out and is gone near the ground.
- **Zoom (`globeTiles.js`, `globeCamera.js`):** the closer you come, the finer the map, from the whole planet down to streets and single buildings. Each view gets the tiles that match its size on screen (`lib/tiles.js` picks them), and the coarser ones stay until the finer ones are there. How far down it goes depends on the place: the camera stops where the last real picture ends, about 200 m up over a city and 6 km over the open sea. The wheel, a pinch, a double click or double tap zoom towards the place under the pointer; close up a drag holds on to the ground. Below 1,900 km a small globe button leads back out. There is no tilt, no relief and no 3D buildings.
- **Modes and map sources:** a Normal / Satellite toggle picks the map, and the choice is remembered. `src/lib/mapSources.js` lists where the tiles come from, all free and without a key, best first: OpenStreetMap, then Esri's World Street Map, for Normal; Esri World Imagery for Satellite, with Esri's place names over it from about 1,500 km down. A server that is down or refuses us is skipped. The credit of whoever made the map is always on screen; keep it there, their terms ask for it.
- **Without tiles:** underneath lies a picture of our own from `public/textures/`, so the globe is never black. While tiles load that is a small one in the map's colours (`earth-plain.webp`, drawn from Natural Earth's public-domain outlines, or `earth-blue-marble-small.jpg`); while no server answers at all it is the detailed one with relief (`earth-day.jpg`, `earth-blue-marble.jpg`, `earth-topology.png`), and the tiles come back by themselves.
- **Points:** each layer has its own shape, coloured by severity (1 slate, 2 green, 3 amber, 4 orange, 5 red; see `src/lib/severity.js`). Official alerts and earthquakes from M4.5 also get a faint ripple. From far out a crowded area is one marker with a count, which opens up as you come closer; close up markers keep their size on screen. Hovering shows title, source and, for anything that isn't live, its trust label (titles are HTML-escaped, since they come from third-party feeds).
- **Performance:** at most 600 points (most severe, then newest) and 30 rings. Unchanged events keep their object identity between polls, so a refresh only adds or removes the meshes that really changed. At most 320 tiles per layer stay in memory (200 on touch screens), and requests for places nobody looks at any more are cancelled. The WebGL context is released on unmount.
- **Motion:** the globe spins gently once on load; dragging, zooming, or clicking it (even the background) stops that spin for good — it never resumes on its own. With `prefers-reduced-motion` there is no auto-rotate, no rings, no fly-to animation and no gliding on after a flick.
- **No WebGL:** the globe shows a short message instead of crashing the page.

The globe (react-globe.gl and three.js, about 2 MB) is its own lazy chunk that only loads when World is first opened; `AppShell` itself is also lazy, so the front page needs neither it nor Leaflet.

## The local map (`LocalMap`)

`src/app/LocalMap.jsx` is a real Leaflet map (`react-leaflet`), centred on the chosen location:

```jsx
<LocalMap center={{ lat, lng }} events={events} radiusKm={15} onSelectEvent={setSelectedEvent} />
```

- **Tiles:** Esri's free, keyless "gray canvas" basemaps (`World_Light_Gray_Base` / `World_Dark_Gray_Base`, each with a matching `..._Reference` layer on top for roads and place labels). CartoDB's anonymous basemaps started requiring an API key partway through this build — their tiles now render an "API KEY REQUIRED" watermark — so this project uses Esri's instead. Esri only serves these up to native zoom 16.
- **Markers:** the centre point gets the same pin, with a halo, as before; each event gets a pin coloured by severity tier (reusing the app's existing blue/amber/crimson tokens, not the globe's 5-colour scale) and opens the shared `EventPanel` on click.
- **Radius:** a translucent circle shows the active radius (chosen next to the location, 15 km by default). The map keeps the whole circle in view until someone pans or zooms.
- **Empty state:** "No active signals within {radius} km" if the location has none, without hiding the map itself.
- **Recenter button:** brings the whole circle back into view.
- **Wards (Jaipur):** `src/lib/scoreWards.js` scores each ward as hazard times exposure, from real signals only.

## Choosing a place

The address bar is the source of truth: `/app/local?lat=48.853&lng=2.349&name=Paris&r=25`. So "Copy link", reload and the back button all work, and anyone opening the link sees the same area. Without parameters the last place is restored from `localStorage` (`cp.location.v2`), else Amer, Jaipur.

A place can come from the presets (`src/config/locations.config.js`), "Use my location", or search: the command palette (`Ctrl`/`Cmd` + `K`, or `/`) looks up any place through Open-Meteo's geocoding, and also jumps to views, events and settings. A failed geolocation shows a short note and changes nothing.

## Shared event detail panel (`EventPanel`)

One panel, used by both the globe and the map. `AppShell` owns the `selectedEvent` state and renders `<EventPanel event={selectedEvent} onClose={...} />` once; it renders nothing while `event` is null.

- Slides in from the right on desktop, as a bottom sheet on mobile (Framer Motion; instant with `prefers-reduced-motion`).
- Shows title, type, a severity chip (coloured via `src/lib/severity.js`), a badge for anything that isn't live (estimated, static, media), source, relative + absolute timestamp, coordinates (with a link to OpenStreetMap), and a plain-language rendering of the event's `raw` object.
- Closes on Escape, on a backdrop click, or via the close button; traps Tab focus while open and restores focus to whatever was focused before it opened.

## Shared theme (`ThemeProvider`)

`src/app/ThemeProvider.jsx` holds `"light" | "dark"` in context. Deliberately not persisted (no `localStorage`, no `prefers-color-scheme` fallback) - every fresh load's first impression is light, regardless of the OS/browser preference or an earlier session's choice; dark only lasts as long as someone has actually clicked the toggle this session. `useTheme.js` is now a thin `{ dark, toggle }` wrapper over that context, kept so existing consumers (`ThemeButton`, `GlobeView`) didn't need to change. The toggle in the header and the floating button both read/write the same state, and it propagates to the globe (`data-theme`) and the map (tile URLs) without either prop-drilling through the other.

The front page and the World screen are dark in both themes.

## Shared data layer

`src/lib/live.js` keeps one `Resource` per URL, shared by every component that needs it. When the backend's `/api/stream` announces changed data, they reload; without the stream they poll. A hidden tab pauses.

A request fails now and then, and nobody needs to hear about it. It is repeated after a second, then with growing pauses up to 15 s, and the last good data stays on screen. As soon as the server answers anyone, everyone who is waiting asks again. The stream is replaced when its pings stop.

`src/lib/connection.js` turns all requests of the page into one state, and `src/app/Connection.jsx` is the only place that words it:

| State | Shown as | When |
| --- | --- | --- |
| `connecting` | Connecting… | the first seconds |
| `waking` | Waking the server… | no answer for 5 s, and the server may have been asleep: first visit, or 10 min without contact. After 2 min it becomes `reconnecting` |
| `live` | "12 live sources" | it answers, or has been silent for less than 20 s |
| `reconnecting` | Reconnecting… | no answer to anything for 20 s |
| `offline` | You are offline | the device has had no network for 5 s |

`src/app/useEvents.js` builds the hooks on top of it: `useGlobalEvents`, `useLocalEvents`, `useArea` (`/api/local`), `useHotspots` (`/api/globe`), `useHealth`, `useWards`. Every event is checked against the backend schema before use; malformed ones are dropped.

The backend address lives in `src/lib/api.js` (`VITE_API_BASE`, see `.env.example`).

## Notes on the port

- The project started from a Next.js landing page (`mitarthpathak/citysync-landing-page-design`), since replaced.
- Next.js specifics were replaced: `<Analytics />` from `@vercel/analytics/react` (production builds only), page metadata moved into `index.html`, and `vercel.json` adds the SPA rewrite so `/app/local` works on a direct visit.
- Outside Vercel, `npm run preview` logs a 404 for `/_vercel/insights/script.js`. That is the analytics script and is harmless; it does not run in `npm run dev`.
- `src/components/ui/button.jsx` and `components.json` come from the original project (unused by the landing page, kept so `npx shadcn add ...` still works).
- `src/styles/app.css` holds the colours and the shared parts (map, charts, dialogs), scoped under `body.cp-body`.

## What is not live

Traffic on Jaipur's main roads (unless the server has a TomTom key) and how busy its monuments are: both are the backend's own estimates. They carry an **ESTIMATED** badge, are shown as "about" or as a range, and are never strong enough to raise the area pulse. How they are worked out is in the main README. River and rain forecasts carry the same badge.

Simulated data appears only when the server runs in its offline demo mode; the top bar then says "Demo data".
