# Gevel 3D

Een 3D-omgeving in de browser met een Gaussian-splat-scan van een gevel (3DMakerPro Eagle + RayStudio).
Je telefoon werkt als venster ("magic window"): houd hem voor je en draai rond om de gevel te bekijken.

## Bediening

| Actie | Telefoon | Laptop |
|---|---|---|
| Rondkijken | Telefoon draaien | Slepen met de muis |
| Bijdraaien | Horizontaal slepen met je vinger | — |
| Lopen | Joystick linksonder | W A S D of pijltjestoetsen |
| Omhoog / omlaag | ▲ ▼ | E / Q |
| Bewegingssensor aan/uit | 🧭 | — |
| Terug naar beginpunt | ⟲ | — |

## Een eigen scan toevoegen

1. Exporteer in RayStudio de Gaussian splat als `.ply`.
2. Zet hem om naar een kleiner `.splat`-bestand (GitHub accepteert max. 100 MB per bestand):
   ```
   python tools/ply_to_splat.py gevel_splat.ply scans/gevel.splat --radius 40
   ```
   `--radius` knipt alles weg dat verder dan zoveel meter van het beginpunt van de scan ligt.
3. Pas zo nodig `config.json` aan.

## config.json

| Instelling | Betekenis |
|---|---|
| `splat` | Pad naar het scanbestand (`.splat`, `.ply`, `.spz` of `.ksplat`) |
| `upAxis` | Welke as omhoog wijst in de scan: `z` (Eagle), `y` of `-y` |
| `start` | `origin` = beginpunt van de scan, `center` = midden van de scan |
| `eyeHeight` | Extra hoogte boven het beginpunt (meter) |
| `walkSpeed` | Loopsnelheid (meter per seconde) |

Testen met een ander bestand zonder `config.json` te wijzigen: `index.html?splat=scans/ander.splat`.

## Lokaal testen

```
python -m http.server 8000
```
en open `http://localhost:8000`. Voor de bewegingssensor op je telefoon is HTTPS nodig, dus test op je telefoon via GitHub Pages.

## Gebouwd met

- [Three.js](https://threejs.org) (MIT)
- [Spark](https://sparkjs.dev) voor Gaussian splats (MIT)

Beide staan in `lib/`, zodat de site ook zonder externe CDN werkt (en later makkelijk als app verpakt kan worden).
