# Particle Studio (working name): particle film editor

It began as a fan motion-graphics film for John Summit's "Where Your Heart Is"; that film and "Experts Only" are now two of its projects. The app name lives in one constant, `APP_NAME` in `src/constants.ts` (Python: `APP_NAME` at the top of `studio_server.py`). **studio3** is the editor and renderer: Vite 8, React 19 with React Compiler (oxc, no Babel), TanStack Router (addresses), TanStack Query (server data), Zustand + immer (the open project), and a WebGL2 particle engine. TanStack Virtual draws the versions list, the only list without a limit; it needs `'use no memo'`. A local Python server (`tools/studio_server.py`, port 8771) serves it and does all file, ffmpeg and AI work. Git repo: `main` branch, pushed to GitHub `shadows`.

## STRICT code rules (the user's; they override the existing code's style)
- No `useMemo` / `useCallback` / `React.memo`: React Compiler handles memoization.
- No comments in code: no docstrings, no CSS or GLSL comments either. Self-documenting names. The only exception is an `oxlint-disable-next-line <rule>` directive.
- One constants file, `src/constants.ts`, is the single source of truth. It holds:
  - formats (`PHONE_FORMAT`, `FORMAT_PRESETS`);
  - the app name and storage keys (`APP_NAME`, `STORAGE_PREFIX`, `RECENT_PROJECTS_KEY`, the old `wyhi-studio3-*` keys in `LEGACY_STORAGE`) and `MAX_BEATS_PER_BAR` (tempo, downbeat and sections live in each song's `song.json`);
  - particle counts (`MAX_PARTICLES` = 2M targets drawn in full by Final/Master, `BASE_PARTICLES` = the 1M that preview counts and emitter pools are based on, `PARTICLES_PER_QUALITY`);
  - timeline layout, timings and limits;
  - server endpoints (`SERVER.*`), how long server data counts as fresh (`SERVER_DATA_FRESH_MS`) and storage keys;
  - target-building tuning.

  Domain tables stay in the model: param groups, presets, shaders, shader enum codes. Python keeps its constants at the top of the module. Put any new literal in `src/constants.ts`.
- YAGNI: only what the request needs. Delete dead code.
- File names are kebab-case (`use-media-picking.ts`), enforced by oxlint (`unicorn/filename-case`). Component and function names keep their own case. TanStack Router dictates the names in `src/routes/` and `src/routeTree.gen.ts`; Python files stay snake_case. Never give a `.ts` and a `.tsx` file in one folder the same name.
- TypeScript strict (`strict` + `noUnusedLocals` + `noUnusedParameters`, all enforced in tsconfig), written as TypeScript:
  - one declaration per `const`;
  - descriptive names;
  - named object types instead of data tuples (`ParamGroup` is `{ title, params }`), while vectors and matrices stay numeric tuples;
  - no `any`;
  - export only what another file imports.
- Oxlint is type-aware (`oxlint-tsgolint`): floating and misused promises, unsafe `any`, needless assertions and unhandled union members are errors. Off on purpose: `consistent-return` (`noImplicitReturns` covers it) and `no-unsafe-type-assertion` (saved data and typed `Object.keys` need narrowing). `tsc` still does the type check, because oxlint's `--type-check` ignores `tsconfig.node.json`.
- `noUncheckedIndexedAccess` would raise 726 errors today: a separate decision, so don't turn it on as a side effect.

## Where to change what (go straight there; Grep with -n, then Read with offset)

| You want to change… | File(s) |
|---|---|
| A **scene/look/emitter parameter** (new slider, default, range) | `src/model/project.ts` (`SCENE_GROUPS`, `LOOK_GROUPS`, `EMITTER_GROUPS`, `EMITTER_PRESETS`) → type in `src/model/types.ts` → value into the frame in `src/model/derive.ts` (`compile()`) → uniform in `src/engine/engine.ts` (`['uName', val('x')]`) → used in `src/engine/glsl.ts` |
| Particle physics / shading / depth relief / edges | `src/engine/glsl.ts` (shaders), `src/engine/engine.ts` (uniforms, passes, targets), `src/engine/frame.ts` (one frame: positions are computed at the start and end of the shutter once, and each pass draws its own slice of that time) |
| Shader compile time: `formShader` makes two programs, `FS_FORM` (no transition effect, needed at start) and `FS_FORM_EFFECTS` (compiled only for a project that uses effects). Every extra loop or call of `flowIn`/`flowOut`/`structureOrder` there adds seconds to the first start, so new effects join the existing calls | `src/engine/glsl.ts`, `src/engine/engine.ts` |
| Even picture brightness (`COVERAGE_EVENING`: HDR alpha holds how densely particles cover a pixel, the final pass divides the grain out) and sharpening (`PICTURE_SHARPENING`) | `FS_COMP` in `src/engine/glsl.ts` |
| Frame drawing, passes, motion blur, 16-bit output | `src/engine/frame.ts` |
| Transitions, camera moves, looks | `src/model/transitions.ts`, `project.ts` (`TRANS`, `CAMP`, `LOOKS`) |
| Camera float (continuous drift on every clip) | `addCameraFloat` in `src/model/derive.ts`, tuning `CAMERA_FLOAT` in `src/constants.ts`, sliders `float` / `floatSpeed` in `project.ts` |
| Fly-between-targets camera (Sure Target style): `scene.camMode` = `targets` puts every clip at its own spot (`targetLayout` stack/row/helix/scatter, `targetSpacing`, or the clip's own `place`) and flies the camera stop to stop (`flyBeats`, `flyPull`, `flyBank`); a clip's `targets` are points on its picture `{ x, y, zoom, angle }` visited in order. The layer really moves through space (`placeAt`), so fast flights tear particles off | `buildTargetFlight` / `clipPlaces` in `src/model/camera.ts`, tuning `TARGET_CAMERA` in `src/constants.ts`, sliders in the `Camera targets` group of `SCENE_GROUPS`, per-clip pad `src/ui/inspector/camera-targets.tsx`, aim offset `aimX`/`aimZ` in `camMats` (`src/engine/frame.ts`) |
| Song tempo / bars / sections (read from `assets/songs/<id>/song.json` by `setSong`; the film song `wyhi`: 133.92 BPM, bar 0 at 0.36 s, 4 beats per bar, 192.737 s) | `src/model/song.ts`, beat pulse `src/model/pulse.ts`. Every song, the film's included, is a library folder `assets/songs/<id>/` (`song.json`, `track.wav`, `track.m4a`, `track.original.wav`, `song-edit.json`) |
| Emitter rate source (Manual, or follows layer / camera / its own path speed from `rateStartMph` to `rateFullMph`; old `trigger`/`trigMph`/`trigRamp` saves migrate in `sanitize()`) | `EMITTER_GROUPS` in `src/model/project.ts`, rate column of the emitter table in `src/model/derive.ts`, UI `src/ui/inspector/emitter-panel.tsx` |
| Keyframes, interpolation, easing | `src/store/slices/keyframes.ts`, `src/model/ease.ts` |
| Editor state (clips, emitters, params, undo) | `src/store/slices/*.ts`, `src/store/types.ts` |
| Addresses and pages (TanStack Router): `/projects`, `/new?song=<id>`, `/trash`, `/projects/<id>`, `/projects/<id>/versions`; `/` goes to `/projects` | one file per address in `src/routes/` (each page is its own bundle), router `src/router.ts`; `src/routeTree.gen.ts` is generated by the Vite plugin, never edit it. Leaving a project saves it first and is refused while a render runs: `src/app/use-safe-leaving.ts` |
| Data from the server (TanStack Query): projects, media, songs, depth jobs, versions. The query cache is the only copy; the store never holds them | `src/server/*.ts` (queries, `useProjects` / `useMedia` / `useSongs`, and the calls that change them), client and error reporting `src/server/client.ts`. Every `useMutation` names itself in `meta: { doing, failed }`; a failure is shown from there, so no `try/catch` in components. Code outside React reads `mediaNow()` |
| Opening a project (no page reload): the route loads it, `enterProject` puts it in the store, `opening` counts openings and remounts the editor. The canvas, WebGL engine and audio element live once in `runtime` and are moved into the page by `showPreviewIn` | `src/app/open-project.ts`, `src/routes/projects.$projectId.tsx`, `src/ui/editor.tsx`, `enterOpenProject` in `src/runtime.ts` |
| Projects: meta `{ id, name, songId, accent: { hex, rgb } }` on every `Project`; server calls (list, trash, versions) in `src/server/projects.ts`, autosave queue in `src/store/persistence.ts` | projects screen `src/ui/projects/` (`HomeLayout`; pages: projects, trash, new project), search/order/free names `src/model/project-list.ts`, tabs `src/ui/project-tabs.tsx`, name + accent popover `src/ui/project-details.tsx` (`setAccent` in `project.ts` also recolours what still has the old accent), templates `PROJECT_TEMPLATES` + `templateProject` in `src/model/project.ts` |
| Versions: before a save the server copies the file to `assets/projects/_versions/<id>/<ms>.json` (at most every `VERSION_GAP_S`, always before a restore or a forced save; copies are never deleted) | `keep_version` / `version_due` in `tools/studio_server.py`, UI `src/ui/versions-dialog.tsx` |
| Two windows on one project: a save sends `If-Match` with the revision it opened (`ETag` = file mtime); 412 → `save.state` `conflict` → dialog. Also checked on window focus. `If-Match: *` overwrites and keeps the other state as a version | `src/store/persistence.ts`, `src/app/use-other-window-check.ts`, `src/ui/other-window-dialog.tsx` |
| Remembered view: panel layout per browser, playhead / zoom / loop / selection per project (`localStorage`, written on `pagehide`) | `src/store/view-memory.ts`, `src/app/use-remembered-view.ts` |
| Saving: status in the store (`save`: saved / saving / failed), debounced autosave, retry every `SAVE_RETRY_MS`, last save sent on F5 or close (`beforeunload`, asks to stay only when a save failed or is too big for `keepalive`) | `src/store/persistence.ts`, `useSaveOnLeave` in `src/app/shell.tsx`, label `SaveLabel` in `src/ui/toolbar.tsx` |
| Pictures missing from the library: the clip keeps the id, is marked Missing on the timeline and draws the nebula; importing a file that gets the same id brings it back. Never swap a missing id for the nebula in saved data | `missingMedia` / `clipLabel` / `readSubject` in `src/model/elements.ts`, `buildTarget` in `src/targets/index.ts`, which projects use a picture `src/app/media-uses.ts` |
| The two films as data (seeded once, when the server has never had them) | `src/model/films/*.json`, `src/model/films.ts` |
| Import of old browser autosaves (`wyhi-studio3-<film>`, `wyhi-studio3-<film>@<song>`, `wyhi-studio2-<film>`) and of project files | `src/app/import-saves.ts`, run once per page load by `src/app/browser-saves.ts`; never deletes or rewrites those keys |
| Render presets (draft/final/master), render loop, `window.__studio3` | `src/runtime.ts` (`renderPresets`, `renderRange`); MP4 frames are encoded and sent by workers while the next one is drawn: `src/server/frame-uploads.ts`, `frame-worker.ts` |
| One render on the server: `POST /api/renders` checks the range and the song's audio before the first frame and gives the render its own folder `frames/movie-<id>/`, so two windows can render at once; frames go to `/api/renders/<id>/frames/<n>`, then `/finish`, or `DELETE` to stop. ffmpeg encodes while frames arrive; MP4 frames may come out of order, master frames may not. A finished movie never replaces another one: it becomes `name (2).mp4` | `Render`, `StreamRender`, `MovieRender`, `MasterRender` in `tools/studio_server.py`, dialog `src/ui/render-sheet.tsx` |
| Transitions: timing in `src/model/transitions.ts`, particles in `FS_FORM` (`src/engine/glsl.ts`), numbers in the `*_TUNING` constants. Kinds in `KEEPS_PHOTO_COLOUR` paint photo particles in their own colour (`ownColour` per picture, 0 for text and emblems and when the accent is on). `crumble` (Disintegration) and `whirl` (Particle whirl): a share of the particles gathers into gold / ice / teal strands (`gathers`, `strandOf`, `whirl`; `CRUMBLE_TUNING`, `WHIRL_TUNING`), the accent replaces those colours. Random picks over 2M particles need `evenRoll`, the sine hash `hh` draws a moiré | compare on photos and on text |
| Timeline lanes (air speed, emitters, audio, graph, keyframes) | `src/ui/timeline/*-lane.tsx`, shell `src/ui/timeline.tsx`. Selection / graph / folding: `use-timeline-state.ts`. Speed rules: place things with `atBar()` / `barsWide()` (`layout.ts`, percent of the song width, so zooming re-renders no clip or key); in events read the zoom from `axisRef` of `useTimeline()`; only canvases and the zoom slider use `useAxis()`; draw through `lane-canvas.tsx`, which paints just the visible part |
| Clips lane: drag to swap or move, cut handles, transitions, drop from the library, clip menu | `src/ui/timeline/clips/*`; what the pointer is doing is one union, `LaneGesture` in `lane-gesture.ts` (its own small store); where a drop lands `clip-drop.ts` |
| Moving around the timeline: zoom keeps the bar under the pointer (slider: the playhead), the playhead is scrolled into view on every seek, ruler and clips lane are pinned | `use-anchored-zoom.ts`, `use-playhead.ts` in `src/ui/timeline/`, `.lane.clips` in `src/styles.css` |
| Selecting a clip or an emitter shows it in the preview (not while playing; key selection never moves the playhead) | `src/app/use-preview-follows-selection.ts`, which moment is shown `src/model/showcase.ts` |
| Recompiling after an edit: rests 3x as long as the last compile took (`COMPILE_REST_RATIO`); UI that shows compiled values subscribes with `useCompiled` | `recompileOnEdits` in `src/runtime.ts`, motion table `src/model/motion-table.ts` |
| Snapping: the nearest of the grid, cuts, keys, emitters, sections and the playhead; Alt or Snap off = free | pure rules `src/model/snapping.ts`, used in drags through `createSnapper` in `src/ui/timeline/snapping.ts`; a drag reports `snappedTo` for the guide line and the tip |
| Rearranging clips (swap, move, insert, duplicate, paste, delete) | pure functions in `src/model/arrange.ts`: clips stay contiguous and the song length never changes; `motion.*` keys travel with their clip, `wind` and emitter keys stay with the song. Actions in `src/store/slices/clips.ts` |
| Inspector panels | `src/ui/inspector/*.tsx` (ClipPanel, EmitterPanel, EmitterExtras, KeyPanel, ParamGroups) |
| Library (media, songs, emitters, elements) | `src/ui/library/*.tsx` |
| Changing the song of the open project: keeps a version first, then fits the edit (`kept` = same bars, `squeezed` = every cut, key and emitter moves with its clip when the new song is too short; a cut goes to the nearest bar or beat only if that moves it by at most `CUT_SHIFT_SHARE` of the shorter clip beside it) | `changeSong` in `src/app/open-project.ts` (use it through `useChangeSong`), rules in `src/model/song-fit.ts` |
| Selecting several pictures in Media (drag box, Ctrl-click, Delete). It runs on HTML5 drag events, so the same drag becomes carrying one picture when it leaves the library | `src/ui/library/use-media-picking.ts` |
| Importing photos, videos and songs (buttons and dropping anywhere in the window) | one importer, `src/app/import-files.ts`, checks that the browser can read the file before it uploads; window drop `src/app/file-drop.tsx`; messages `src/app/notices.ts` + `notice-list.tsx` |
| What happens when something breaks: a panel crash shows in its own panel, a project that will not open shows the recovery screen, an unreadable picture draws the nebula and is marked | `src/app/crash-guard.tsx`, `panel-guard.tsx`, `recovery-screen.tsx`, `onUnreadable` in `src/engine/bridge.ts`, `src/ui/use-subject-view.ts` |
| Reusable controls (Slider, NumField, ParamRow, Popup, ContextMenu) | `src/ui/controls/` |
| Render dialog / output formats | `src/ui/render-sheet.tsx`, `src/ui/format-picker.tsx` |
| Boot, depth-job polling, shortcuts | `src/main.tsx`, `src/app/depth-jobs.ts`, `src/app/shortcuts.ts` |
| Picture width of a clip: every picture is cropped to an upright 3:4 window (`PLANE_HALF_WIDTH`); the per-clip **Whole picture** option (`clip.wholePicture`, wide videos in wide formats only) widens it to the video's own shape | `wholeA`/`wholeB` in `src/model/derive.ts` → `widestHalf` in `engine.ts` → `videoPoint` in `glsl.ts`; checkbox in `src/ui/inspector/video-trim.tsx` |
| Photo/video → particle targets (depth layers, real-scale depth, portrait sampling, logo/titles, video planes) | `src/targets/*.ts` (`index.ts` buildTarget), used by `src/engine/bridge.ts`. Every target is built in a worker (`target-worker.ts`, pool `target-pool.ts`, at most `TARGET_WORKER_LIMIT` = 4: 3 was slower and 5 no faster), nearest the playhead first. Finished photos are kept in the browser's cache storage (`built-photos.ts`: newest 20, dropped when a file or the build changes; not in dev). Code there must stay worker-safe: no `document`, `window` or `localStorage` |
| Text / Logo / Logo over photo elements (a clip's `subject` is the element's JSON, which is also the target-cache key; old ids `title`/`js`/`eo`/`logo`/`combo` migrate at load) | `src/model/elements.ts`, fields `src/ui/inspector/element-fields.tsx`, sampling `maskTarget` in `src/targets/shapes.ts` (bright pixels = particles, red = accent, black = photo window). The Experts logo is the library image `experts_only_logo` (source `assets/logos/experts_only_logo.png`) |
| HTTP API, encode, ProRes master, media library, depth jobs, project store (`/api/projects`) | `tools/studio_server.py` (every route is in the `ROUTES` table at the bottom) |
| Photo depth: MoGe-3 gives real distances and the lens for every photo (`<id>_depthL.png` = 1/metres scaled to 0..1, `<id>_geo.json` holds the scale), but it makes noses about half as high as real ones, so the depth is put together from three sources: big shapes and distances from MoGe-3, face and body relief from Depth Anything V2 Large scaled on the person, the finest creases from MoGe-3's surface directions. No depth model knows what a face is (lips came out in front of the nose), so every face found is then moved to the shape measured by Google's face landmarker; skin and hair detail stay. Person cut-out: BiRefNet → `<id>_person.png`; delete the file to switch it off for one photo. `<id>_labels.png` holds the hair share (red) and the eyes, lips and nostrils (green); delete it for a photo whose cloth is taken for hair, such as a veil. All photos waiting in the queue are made in one run, so each model opens once | `tools/make_depth.py` is only the command; the work is in `tools/photo_depth/`, one job per file: `pipeline.py` (the order of steps), `settings.py` (every path, size and limit), `cutout.py`, `distances.py` (MoGe-3 and a stand-in for scipy), `sparse_layers.py` (plain PyTorch in place of FlexGEMM, which does not compile here), `relief.py` (Depth Anything), `sculpt.py` (joins the three), `google_models.py` (cropping for and running Google's models), `faces.py`, `features.py`, `surface_fit.py`, `labels.py` (hair), `tflite_network.py` (small PyTorch runner for the hair model, which OpenCV cannot open), `files.py`. They run in the `D:\depth-ai\venv` Python. Models: `D:\depth-ai\moge3` (weights CC BY-NC-SA 4.0: non-commercial use only), `D:\depth-ai\face` (two `.tflite` networks unpacked from `face_landmarker.task`, and `canonical_face_model.obj`), `D:\depth-ai\labels`. Tried and dropped: Google's hand model (misses the fingers on about half of the photos, sees hands on cheeks and shoulders) |
| Photo → layers for the particles: `depth-layers.ts` holds only the order of steps. The cut-out detaches and rounds the person; outlines get many small particles; only hair thins into strands (each fringe particle goes to the hair or to the background by the hair's share, in its own un-mixed colour), skin and clothes keep a smooth line; eyes, lips and nostrils get extra particles (`FEATURE_DENSITY`). Particles of measured photos stay close to the surface (`MEASURED_THICKNESS_SHARE` of the Volume thickness setting): scattered as widely as elsewhere they hide noses and hair, and more thickness does not close the hollow back either. Empty cells and jagged hiding borders are healed in `glsl.ts` (`evened`, `hidingBorderShift`) | `src/targets/`: `photo-files.ts` (loading), `depth-cleanup.ts`, `body-shape.ts`, `backdrop.ts`, `hair-strands.ts`, `outline.ts`, `portrait.ts` (sampling) |
| Video depth (`make_depth.py --video`): Video Depth Anything **Small** per shot (Large does not fit the 6 GB GPU), flash-proof cut detection, depth panel and optical-flow push kept at full res through `tools/make_flow.py`; shader snaps depth at edges (`snappedDepth` in glsl.ts) | `tools/video_depth.py`; the model code and weights live in `D:\depth-ai\Video-Depth-Anything` and `D:\depth-ai\models\vda` |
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
**The user sees `dist/`, not `src/`.** The studio at `http://127.0.0.1:8771/` serves the built bundle. After any `src` change, run `npm run build` (or keep `npm run watch` in the background) and tell the user to **reload (F5)**. "I don't see the changes" almost always means the build or the reload was missed. Server (`studio_server.py`) changes need a **server restart**.

## Python tools (server + AI scripts)
- `tools/studio_server.py` uses only the standard library (Python 3.11). Every route is a small function listed in `ROUTES`. Errors come back as JSON `{"error"}`, never as a dropped connection.
- Requests from other sites are refused with 403. So are requests whose Host is not 127.0.0.1/localhost. Test with `curl http://127.0.0.1:8771/...`, not with a LAN IP.
- On Windows the port is exclusive: a second server on 8771 exits with "port is in use" instead of silently sharing the requests.
- Static files: only `/assets`, `/frames`, `/renders` and the built app are public, and folders are never listed. `/app/*` is cached forever (hashed names), everything else revalidates with an ETag (a 304 when unchanged), and `/frames` + `/renders` are never cached. An address without a file extension answers with the app page, so the router can open it; old `/studio3/...` links redirect to `/`. A new server path outside `/api` must also go into `serverPaths` in `vite.config.ts`.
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
- Output goes to `renders/<name>.mp4|.mov`. The unfinished movie is in `frames/movie-<id>/` (git-ignored, removed when the render ends). Media goes to `assets/media/` (git-ignored, large).

## Data rules
- `assets/media.json`, `assets/songs/<id>/` and `assets/projects/<id>.json` hold the user's library, songs and projects. Removing an item moves its files to `_removed/`, as `name (2)` when that name is already there (`move_to_trash`). Never hard-delete.
- `assets/projects/_imports.json` records which browser saves (`browser:<sha256 of key + value>`) and films (`film:wyhi`, `film:experts`) already became projects, so a removed project never comes back. The browser's own `localStorage` keeps only the recent projects (`particle-studio-recent-projects`), the remembered view and the last render settings; which project is open is in the address.
- The user's own project saves (for example `Downloads\wyhi-project.json`) belong to the user. Read them, don't overwrite them.
- Commit only when asked. The user usually says "commit" then "push main".
