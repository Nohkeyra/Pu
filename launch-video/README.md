# Wawasan films

Three vertical films (1080 × 1920, 30 fps) for the Restoran Wawasan app, drawn in code with Remotion.
The app's screens are redrawn piece by piece in `src/kit/screens.tsx`; the sign, dishes, photographs,
mascot and colours are the restaurant's own.

| Composition | Length | Song file (not in git) | Trim | BPM |
|---|---|---|---|---|
| `WawasanLaunchFilmVertical` | 900 frames, 30 s | `public/bg-music.mp3` | 211 frames | 130.4 |
| `WawasanWalkthroughVertical` | 1520 frames, 50.7 s | `public/walkthrough-music.mp3` | 33 frames | 90 |
| `WawasanShowcaseVertical` | 900 frames, 30 s | `public/showcase-music.mp3` | 153 frames | 96 |

The songs belong to other people, so git ignores them: put the files back before rendering, and get a
licence before using a film as an advertisement.

```bash
npm install
npm run dev      # preview
npm run lint     # ESLint and TypeScript
npx remotion render WawasanLaunchFilmVertical out/wawasan-launch.mp4 --crf 17
scripts/deliver.sh launch   # even loudness, smaller file to share
```

Sound effects come from the owner's own set. They are not in git either: put them in `public/sfx/` as `riser`,
`punch`, `impact`, `power`, `click`, `ding`, `camera`, `shutter`, `gear` and `typing` (`.wav`).
The ones in `public/sfx/cc0/` are CC0 recordings and are in git; see `CREDITS.md` there.

## Motion blur

The delivered films have the blur of a real camera. After the normal (sharp) render, which also gives the sound:

```bash
BROWSER=<chrome-headless-shell> node scripts/motion-blur.mjs WawasanLaunchFilmVertical out/wawasan-launch.mp4 <empty folder>
python scripts/motion-blur.py <that folder> out/wawasan-launch.mp4 <blurred.mp4>
```

## Where things are

- `src/films/`: one file per film. The `AT` table at the top holds every cut, counted in beats.
- `src/beats.ts`, `src/beatMap.ts`: frame of every beat. `scripts/analyze-beats.py` measures the launch song again.
- `src/kit/`: shared parts: light and wall (`World`), sign (`Sign`), type, phone, screens, map, dish.
- `src/kit/Sounds.tsx`: effects and their levels; the `CUES` list in each film says what sounds when.
- `src/theme.ts`: colours, copied from `tokens/colors.css`; change them there first.

## Things to know

- Every film ends on the download code in `src/kit/qr.ts` (Android APK). Scan a rendered frame after any change to it.
- The launch film opens on 2026 turning into 2027.
- The rider's route and the order in the films are illustrations, not a recorded trip or a real order.
- The quotation is drawn without a number or an amount, because those belong to real orders.
- The price, menu count and Google rating were read in December 2026. Check them before using a film again.
