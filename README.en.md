# Cosmic Voyage · 漫游宇宙

An interactive 3D universe in the browser: from the Solar System to the Milky Way,
the Local Group, the Virgo Cluster, and the Laniakea Supercluster — all running in a
single static page. No backend, no build required to view, works offline.

**Live demo:** <https://memoryjay.github.io/cosmic-voyage/>
**中文说明:** [README.md](README.md)

![Overview](docs/overview.png)

## What's inside

**Solar System**
- Eight planets, dwarf planets, major moons — real orbital elements and rotation rates
- Saturn's rings, Earth's clouds and terminator, atmospheric rim light
- Comets with ion + dust tails (Halley, 67P, Hale-Bopp — real orbital elements)
- Probes: Voyager 1/2 and New Horizons use real ephemerides from JPL Horizons / PDS
- Space stations: ISS, Tiangong, Hubble, JWST — expandable structures, clickable modules
- A "true scale" mode for comparing the compressed layout with real distances

**Sky**
- 8,900 real stars (Hipparcos) with brightness and colour temperature
- 88 IAU constellations plus the Chinese Three Enclosures and 28 Mansions
- Procedural Milky Way dome

**Larger scales**
- Milky Way: four spiral arms, Sgr A*, the Sun's orbit
- Local Group: Milky Way, Andromeda, Triangulum, Magellanic Clouds + 25 named dwarfs
- Virgo Cluster: 1,300+ galaxies, M87 and its jet
- Laniakea Supercluster: cosmic web filaments, the Great Attractor
- Cosmic microwave background

**More**
- Time machine: follows your system clock by default; drag back to 1900–2100,
  or pick a date directly
- Powers of Ten journey (ring layout)
- Seasons / eclipse sandbox
- Collapsible catalogue, fullscreen mode

## Quick start

**Option 1 — single file**

Grab `宇宙漫游-单文件版.html` from the [Releases](../../releases) page and double-click it.
Everything (code + textures) is inlined; no server and no network needed.

**Option 2 — from source**

```bash
python -m http.server 8000
# open http://localhost:8000
```

> The source version uses ES modules and an import map, so `file://` will not work —
> serve it over HTTP (`启动.bat` does this on Windows).

## Controls

- **Mouse**: drag to rotate · wheel to zoom · click a body or label for details
- **Touch**: one finger to rotate · two fingers to pan/zoom · tap to fly there
- Top tabs switch between the four scales; the catalogue on the left flies you anywhere
- Bottom bar: time machine, speed, orbit/label/constellation toggles

## Project layout

```
├── index.html              entry point
├── css/style.css
├── js/                     24 modules (scenes, data, UI)
│   ├── main.js             boot, render loop, UI wiring
│   ├── solar.js            planets, moons, orbits
│   ├── moon.js             lunar theory (Meeus ch. 47)
│   ├── vsop87.js           truncated VSOP87D series (generated)
│   ├── probes.js           spacecraft + ephemeris interpolation
│   ├── cosmic.js           Local Group and larger scales
│   ├── largescale.js       Virgo Cluster, Laniakea
│   └── …
├── vendor/                 three.js r160 (vendored)
├── tools/                  build scripts, ephemeris importers
└── docs/                   screenshots and troubleshooting
```

## Build

```bash
cd tools
npm install          # only esbuild

node build.mjs       # → dist/宇宙漫游-单文件版.html
```

GitHub Actions builds the single file on every push to `main` and attaches it to a
release when you push a `v*` tag.

## Accuracy

| Body | Method | Error |
| --- | --- | --- |
| Planets | VSOP87D truncated (10,720 terms, IMCCE), precession corrected | < 0.1″ |
| Moon | Meeus ch. 47 ELP2000 truncation | ~0.4° in longitude, 0.1% in distance |
| Comets | Real orbital elements + perihelion epoch, Kepler solver | consistent with real orbits |
| Stars | Hipparcos, J2000 | no precession applied (~0.36° over 26 years) |
| Probes | Voyagers: JPL Horizons samples; New Horizons: PDS trajectory table | Voyagers within 0.5 AU |

## Troubleshooting

If the page says "WebGL unavailable", see [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).
The usual cause is a WebGL-disabled browser session (or an in-app WebView such as
WeChat's) — not the project itself.

## License

Code: **MIT** — see [LICENSE](LICENSE).

Third-party assets and data (Solar System Scope textures under CC BY 4.0, three.js under MIT,
VSOP87, Hipparcos, JPL Horizons) are credited in [CREDITS.md](CREDITS.md).
