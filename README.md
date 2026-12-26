# MIDBAR GP

A free racing simulator that runs in the browser. Play: https://midbargp.com

Real circuits and hill climbs of Israel, Laguna Seca, the Nürburgring and three street circuits through Tel Aviv, Haifa and Eilat. JavaScript and Three.js, no game engine.

Гоночный симулятор в браузере: израильские трассы и серпантины, Лагуна Сека, Нюрбургринг и городские круги Тель-Авива, Хайфы и Эйлата. JavaScript и Three.js, без игрового движка.

## Run / Запуск

```bash
npm install
npm run dev
```

The game opens at http://localhost:5199. `npm run build` puts the finished version into `dist/`, `npm test` checks the physics, the circuits and the controls.

## Where things are / Устройство

- `src/core/`: physics (480 steps a second), circuits, rivals, the race itself. Knows nothing about graphics and runs in Node.
- `src/render/`: the world, cars, cameras, effects. `src/game.js` joins the physics and the picture.
- `src/ui/`, `src/main.js`: menu, instruments, touch controls. `src/input.js`: keyboard, gamepad, touch, tilt. `src/audio.js`: engine and tyre sound, synthesised.
- `public/tracks/`: circuits ready to use. `tools/build_*.py` made them from open data.

## Not here / Чего здесь нет

The soundtrack, the trailer, the iPhone and Android apps and the leaderboard server are not part of this repository. The game works without them: it plays without music, and the leaderboard does not load from other addresses.

## Data / Данные

- Road centre lines, roads, buildings: © OpenStreetMap contributors, ODbL.
- Terrain: Copernicus DEM GLO-30. Imagery: Sentinel-2 cloudless 2016 by EOX, CC BY 4.0.
- Laguna Seca: USGS 3DEP lidar and USGS imagery, public domain.
- Nürburgring: ©GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0, www.lvermgeo.rlp.de [data edited].

## Licence / Лицензия

The code is under the MIT licence, see `LICENSE`. The data keeps its own licences. The names and logos of APPartment, HaTykva.app, Rationalis.life, Kuznetsov.ai, DigitalCheck.PRO and «ИИ что дальше?» belong to their owners and are not covered by the licence of the code.
