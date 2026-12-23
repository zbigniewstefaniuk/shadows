# Particle Studio (working name): particle film editor

It began as a fan motion-graphics film for John Summit's "Where Your Heart Is"; that film and "Experts Only" are now two of its projects. The app name lives in one constant, `APP_NAME` in `src/constants.ts` (Python: `APP_NAME` at the top of `studio_server.py`). **studio3** is the editor and renderer: Vite 8, React 19 with React Compiler (oxc, no Babel), Zustand + immer, and a WebGL2 particle engine. A local Python server (`tools/studio_server.py`, port 8771) serves it and does all file, ffmpeg and AI work. Git repo: `main` branch, pushed to GitHub `shadows`.

## STRICT code rules (the user's; they override the existing code's style)
- No `useMemo` / `useCallback` / `React.memo`: React Compiler handles memoization.
- No comments in code: no docstrings, no CSS or GLSL comments either. Self-documenting names. The only exception is an `oxlint-disable-next-line <rule>` directive.
- One constants file, `src/constants.ts`, is the single source of truth. It holds:
  - formats (`PHONE_FORMAT`, `FORMAT_PRESETS`);
  - the app name and storage keys (`APP_NAME`, `STORAGE_PREFIX`, `PROJECT_STORAGE_KEY`, the old `wyhi-studio3-*` keys in `LEGACY_STORAGE`) and `MAX_BEATS_PER_BAR` (tempo, downbeat and sections live in each song's `song.json`);
  - particle counts (`MAX_PARTICLES` = 2M targets drawn in full by Final/Master, `BASE_PARTICLES` = the 1M that preview counts and emitter pools are based on, `PARTICLES_PER_QUALITY`);
  - timeline layout, timings and limits;
  - server endpoints (`SERVER.*`, `ASSETS.*`) and storage keys;
  - target-building tuning.

  Domain tables stay in the model: param groups, presets, shaders, shader enum codes. Python keeps its constants at the top of the module. Put any new literal in `src/constants.ts`.
- YAGNI: only what the request needs. Delete dead code.
- TypeScript strict (`strict` + `noUnusedLocals` + `noUnusedParameters`, all enforced in tsconfig), written as TypeScript:
  - one declaration per `const`;
  - descriptive names;
  - named object types instead of data tuples (`ParamGroup` is `{ title, params }`), while vectors and matrices stay numeric tuples;
  - no `any`;
  - export only what another file imports.
- `noUncheckedIndexedAccess` would raise 726 errors today: a separate decision, so don't turn it on as a side effect.

## Where to change what (go straight there; Grep with -n, then Read with offset)

| You want to change… | File(s) |
|---|---|
| A **scene/look/emitter parameter** (new slider, default, range) | `src/model/project.ts` (`SCENE_GROUPS`, `LOOK_GROUPS`, `EMITTER_GROUPS`, `EMITTER_PRESETS`) → type in `src/model/types.ts` → value into the frame in `src/model/derive.ts` (`compile()`) → uniform in `src/engine/engine.ts` (`['uName', val('x')]`) → used in `src/engine/glsl.ts` |
| Particle physics / shading / depth relief / edges | `src/engine/glsl.ts` (shaders), `src/engine/engine.ts` (uniforms, passes, targets) |
| Frame drawing, passes, motion blur, 16-bit output | `src/engine/frame.ts` |
| Transitions, camera moves, looks | `src/model/transitions.ts`, `project.ts` (`TRANS`, `CAMP`, `LOOKS`) |
| Camera float (continuous drift on every clip) | `addCameraFloat` in `src/model/derive.ts`, tuning `CAMERA_FLOAT` in `src/constants.ts`, sliders `float` / `floatSpeed` in `project.ts` |
| Fly-between-targets camera (Sure Target style): `scene.camMode` = `targets` puts every clip at its own spot (`targetLayout` stack/row/helix/scatter, `targetSpacing`, or the clip's own `place`) and flies the camera stop to stop (`flyBeats`, `flyPull`, `flyBank`); a clip's `targets` are points on its picture `{ x, y, zoom, angle }` visited in order. The layer really moves through space (`placeAt`), so fast flights tear particles off | `buildTargetFlight` / `clipPlaces` in `src/model/camera.ts`, tuning `TARGET_CAMERA` in `src/constants.ts`, sliders in the `Camera targets` group of `SCENE_GROUPS`, per-clip pad `src/ui/inspector/CameraTargets.tsx`, aim offset `aimX`/`aimZ` in `camMats` (`src/engine/frame.ts`) |
| Song tempo / bars / sections (read from `assets/songs/<id>/song.json` by `setSong`; the film song `wyhi`: 133.92 BPM, bar 0 at 0.36 s, 4 beats per bar, 192.737 s) | `src/model/song.ts`, beat pulse `src/model/pulse.ts`. Every song, the film's included, is a library folder `assets/songs/<id>/` (`song.json`, `track.wav`, `track.m4a`, `track.original.wav`, `song-edit.json`) |
| Emitter rate source (Manual, or follows layer / camera / its own path speed from `rateStartMph` to `rateFullMph`; old `trigger`/`trigMph`/`trigRamp` saves migrate in `sanitize()`) | `EMITTER_GROUPS` in `src/model/project.ts`, rate column of the emitter table in `src/model/derive.ts`, UI `src/ui/inspector/EmitterPanel.tsx` |
| Keyframes, interpolation, easing | `src/store/slices/keyframes.ts`, `src/model/ease.ts` |
| Editor state (clips, emitters, params, undo) | `src/store/slices/*.ts`, `src/store/types.ts` |
| Projects: meta `{ id, name, songId, accent: { hex, rgb } }` on every `Project`; server store + debounced autosave + open (reload) | client `src/store/persistence.ts`, home gallery `src/ui/ProjectsHome.tsx` (toolbar Projects button, and the first load of a browser-tab session), recent-project tabs `src/ui/ProjectTabs.tsx`, new-project templates `PROJECT_TEMPLATES` + `templateProject` in `src/model/project.ts` |
| The two films as data (seeded once, when the server has never had them) | `src/model/films/*.json`, `src/model/films.ts` |
| Import of old browser autosaves (`wyhi-studio3-<film>`, `wyhi-studio3-<film>@<song>`, `wyhi-studio2-<film>`) and of project files | `src/app/importSaves.ts`; never deletes or rewrites those keys |
| Render presets (draft/final/master), render loop, `window.__studio3` | `src/runtime.ts` (`renderPresets`, `renderRange`) |
| Timeline lanes (clips, air speed, emitters, audio, graph) | `src/ui/timeline/*Lane.tsx`, shell `src/ui/Timeline.tsx` |
| Inspector panels | `src/ui/inspector/*.tsx` (ClipPanel, EmitterPanel, EmitterExtras, KeyPanel, ParamGroups) |
| Library (media, songs, emitters, elements) | `src/ui/library/*.tsx`, import `mediaImport.ts` |
| Reusable controls (Slider, NumField, ParamRow, Popup, ContextMenu) | `src/ui/controls/` |
| Render dialog / output formats | `src/ui/RenderSheet.tsx`, `src/ui/FormatPicker.tsx` |
| Boot, depth-job polling, shortcuts | `src/app/*.ts` |
| Picture width of a clip: every picture is cropped to an upright 3:4 window (`PLANE_HALF_WIDTH`); the per-clip **Whole picture** option (`clip.wholePicture`, wide videos in wide formats only) widens it to the video's own shape | `wholeA`/`wholeB` in `src/model/derive.ts` → `widestHalf` in `engine.ts` → `videoPoint` in `glsl.ts`; checkbox in `src/ui/inspector/VideoTrim.tsx` |
| Photo/video → particle targets (depth layers, real-scale depth, portrait sampling, logo/titles, video planes) | `src/targets/*.ts` (`index.ts` buildTarget), used by `src/engine/bridge.ts` |
| Text / Logo / Logo over photo elements (a clip's `subject` is the element's JSON, which is also the target-cache key; old ids `title`/`js`/`eo`/`logo`/`combo` migrate at load) | `src/model/elements.ts`, fields `src/ui/inspector/ElementFields.tsx`, sampling `maskTarget` in `src/targets/shapes.ts` (bright pixels = particles, red = accent, black = photo window). The Experts logo is the library image `experts_only_logo` (source `assets/logos/experts_only_logo.png`) |
| HTTP API, encode, ProRes master, media library, depth jobs, project store (`/api/projects`) | `tools/studio_server.py` (every route is in the `ROUTES` table at the bottom) |
| AI depth (Depth Anything V2) / real scale (Depth Pro → `<id>_geo.json`) / person cut-out (BiRefNet → `<id>_person.png`: rounds the body and detaches it from the background in `depthLayers.ts`; delete the file to switch it off for one photo) / optical-flow push / fg-bg bake (unused by the studio) | `tools/make_depth.py`, `tools/make_geo.py`, `tools/make_person.py`, `tools/make_flow.py`, `tools/bake_layers.py`; they run in the `D:\depth-ai\venv` Python |
| Video depth (`make_depth.py --video`): Video Depth Anything **Small** per shot (Large does not fit the 6 GB GPU), flash-proof cut detection, depth panel kept at full res through `make_flow.py`; shader snaps depth at edges (`snappedDepth` in glsl.ts) | `tools/video_depth.py`; the model code and weights live in `D:\depth-ai\Video-Depth-Anything` and `D:\depth-ai\models\vda` |
| Song analysis / bar-exact edits (repeat bars, restore) | `tools/song_analyse.py`, `tools/song_edit.py --song <id>` |

The biggest files are `project.ts`, `engine.ts`, `derive.ts`, `runtime.ts` and `glsl.ts`. **Do not read them whole.**

## Commands (run from `studio3/`, in Bash)
```bash
npx oxfmt <only the files you changed>      # never bare `npx oxfmt` while another session is working
npx tsc -p tsconfig.json                    # quick type-check (~5 s)
npm run check                               # oxlint + oxfmt --check + typecheck + vite build (what "done" means)
npm run build                               # rebuild dist/ (the served app)
REACT_COMPILER_LOG=1 npx vite build         # show components React Compiler skipped
```
**The user sees `dist/`, not `src/`.** The studio at `http://127.0.0.1:8771/studio3/dist/index.html` serves the built bundle. After any `src` change, run `npm run build` (or keep `npm run watch` in the background) and tell the user to **reload (F5)**. "I don't see the changes" almost always means the build or the reload was missed. Server (`studio_server.py`) changes need a **server restart**.

## Python tools (server + AI scripts)
- `tools/studio_server.py` uses only the standard library (Python 3.11). Every route is a small function listed in `ROUTES`. Errors come back as JSON `{"error"}`, never as a dropped connection.
- Requests from other sites are refused with 403. So are requests whose Host is not 127.0.0.1/localhost. Test with `curl http://127.0.0.1:8771/...`, not with a LAN IP.
- On Windows the port is exclusive: a second server on 8771 exits with "port is in use" instead of silently sharing the requests.
- Static files: `/studio3/dist/assets/*` are cached forever (hashed names), everything else revalidates with an ETag (a 304 when unchanged), and `/frames` + `/renders` are never cached.
- Lint and types: `ruff check tools && ruff format tools` (settings in `tools/ruff.toml`) and `ty check --python-version 3.11 tools/studio_server.py`. Neither tool is installed globally. Run them with `uvx`, or install them in the scratchpad with `pip install --target <scratch>/pytools ruff ty`.
- Benchmark and probe the server against a throw-away copy: a temp root with `assets/media.json` = `[]`, started on another port such as 8792. Never test against the real 8771.

## Restart the studio server safely
Use `~/.claude/skills/wyhi-studio/scripts/restart-server.ps1`. It refuses to run while a render is writing frames or a depth job is running, kills only the 8771 `studio_server.py` (worktree servers on other ports keep running), restarts it hidden as `studio_server.py <film_dir> <frames_dir> 8771` and prints the media count. Run `python -I -m py_compile tools/studio_server.py` first.

## Verify in the browser (no screenshots needed for logic)
`window.__studio3` (`runtime` in runtime.ts) exposes:
- `engine`, `targets`, `compiled` (its `project`);
- `store` (Zustand) and `play`;
- `drawAt(t)`, `still(t, n, {w,h})` and `renderApi.{renderRange, measureRender, presets}`.

In the snippets below, `const studio = window.__studio3`.
- Wait for boot: `await studio.targets.ensureAll([...new Set(['nebula', ...studio.compiled.project.clips.map(c => c.subject)])])`.
- A still at time t: `await studio.still(t, 90001, {w:540,h:960})` writes `frames/90001.jpg`. Read that file to look at it. Use numbers ≥ 90000 for test frames and delete them afterwards.
- Timing: `await studio.renderApi.measureRender(studio.renderApi.presets(fmt).final, t)`.
- "studio is busy": a render or playback is running. Stop it (`studio.render.stop = true`) or wait. Don't fight it.
- Pane hidden means throttled rendering and 45 s JS timeouts (see the global rules).

## A/B before claiming "better" (visual changes)
1. Before editing, take stills at 3 fixed timestamps (an intro moment, drop 1 at 0:39.79, a video clip) into the scratchpad.
2. Make the change, rebuild, take the same stills.
3. Stack them with `ffmpeg -i before.jpg -i after.jpg -filter_complex hstack ab.jpg`, look at the result, and send the user `ab.jpg`.
4. If the user says it is worse: revert first (`git diff`/`git checkout -- file`), ask what to keep, then iterate.

## Renders
- Draft (half res, 30 fps) is fast, about 50 fps. Final (60 fps, 4 passes × 1 sub-step, 2M particles, about 0.21 s/frame of wall time, about 42 min for the WYHI film plus the encode) and Master (ProRes 10-bit, 8 passes × 3 sub-steps, 2M; full-film wall time not measured, well over 90 min) must run in the **background**. Measure the first frames before you give an ETA.
- Output goes to `renders/<name>.mp4|.mov`. Frames go to `frames/` (git-ignored). Media goes to `assets/media/` (git-ignored, large).

## Data rules
- `assets/media.json`, `assets/songs/<id>/` and `assets/projects/<id>.json` hold the user's library, songs and projects. Removing an item moves its files to `_removed/`. Never hard-delete.
- `assets/projects/_imports.json` records which browser saves (`browser:<sha256 of key + value>`) and films (`film:wyhi`, `film:experts`) already became projects, so a removed project never comes back. The browser's own `localStorage` keeps only the open project id (`particle-studio-project`).
- The user's own project saves (for example `Downloads\wyhi-project.json`) belong to the user. Read them, don't overwrite them.
- Commit only when asked. The user usually says "commit" then "push main".
