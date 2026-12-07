# Inbetween roadmap

Time estimates assume roughly 8 to 10 hours a week. Each milestone ends with something you can show, so the project is portfolio-ready at any point you stop. Milestones 1 through 5 make a complete, polished vector animation tool. Milestones 6 and 7 add machine learning, and 8 is about presenting the work.

Rule of thumb: **finish and polish a milestone before starting the next.** A smaller project that works beats a bigger one that half works.

---

## Milestone 0: starter (done, in this repo)

What exists: keyframe engine with per-property tracks, easing library including CSS-style cubic béziers, canvas renderer, fixed-fps playback, onion skinning, "on twos" timing, a dope sheet, PNG export of single frames, and unit tests.

**Your first week:** read every file in `src/` (they're short and commented), run the tests, and do the three exercises in the README. You should be able to explain how `sampleProperty` works without looking.

- [ x ] **Make the ball travel.** In `demo-scene.js`, give the ball `x` keyframes so it moves right as it bounces, and make the second bounce lower than the first. Then decide what to do about the loop (stop looping, or bring it back).
- [ x ] **Add an easing.** Add `easeOutBounce` to `easing.js`, write a test for it, then use it on the box.
- [ x ] **Experiment from the console.** Open dev tools and try:
   ```js
   const ball = inbetween.scene.shapes[1];
   inbetween.setKeyframe(ball, 30, { fill: '#3e9ccc' });
   inbetween.refresh();
   ```

---

## Milestone 1: engine depth (1 to 2 weeks)

Make the interpolation engine something you'd trust.

- [ x ] Easing curve editor: a small canvas where you drag two bézier handles and see the curve, like the one in browser dev tools. Store it as `ease: [x1, y1, x2, y2]` (already supported by `resolveEasing`).
- [ x ] Shortest-path rotation option (so 350° to 10° turns 20°, not 340°).
- [ - ] *skipped* Perceptual color interpolation in OKLab instead of RGB. Compare the two side by side; RGB goes muddy in the middle.
- [ x ] More tests: edge cases like two keys on the same frame, a single key, negative frames.

**Done when:** you can recreate any CSS animation timing by hand in your tool.

---

## Milestone 2: a real editor (3 to 4 weeks)

Right now scenes are made in code. This milestone makes the tool usable by someone who isn't you. This is the biggest UI chunk and the part most front-end interviewers will care about.

- [ x ] Click a shape on the canvas to select it (hit-testing: transform the mouse point into the shape's local space).
- [ x ] Undo and redo. Use the command pattern: every edit is an object with `do()` and `undo()`.
- [ x ] Drag to move, with handles for scale and rotation. Moving a shape sets a keyframe on the current frame (auto-key).
- [ ] Properties panel: edit x, y, scale, rotation, fill, ease for the selected keyframe.
- [ ] Add and delete shapes and keyframes; drag keyframe diamonds along the dope sheet to retime.
- [ ] Save and load `.json` files (the data model already serializes).

**Done when:** a friend can animate a bouncing ball from an empty scene without help.

**Read:** the OpenToonz and Pencil2D source code for how they structure timelines and undo.

---

## Milestone 3: animation principles as features (2 to 3 weeks)

This is what makes the project feel like it was built by someone who understands animation, not just tweening.

- [ ] Motion paths: let position follow a bézier curve instead of a straight line, so things move in arcs (Disney principle: arcs). Show the path on the canvas with dots at each frame; the spacing of the dots is the timing, which is exactly how animators read a spacing chart.
- [ ] Automatic squash and stretch: optionally derive scaleX and scaleY from velocity, preserving area (scaleX = 1 / scaleY).
- [ ] Graph editor: plot each property's value over time and edit the curves directly.
- [ ] Per-shape timing overrides (one character on twos, another on ones).

**Done when:** your bouncing ball moves forward in decaying arcs and looks noticeably better than a straight tween.

**Read:** *The Animator's Survival Kit* (Richard Williams), chapters on timing, spacing, and arcs.

---

## Milestone 4: export (1 to 2 weeks)

- [ ] Export a PNG sequence as a zip (JSZip).
- [ ] Export WebM video with `canvas.captureStream()` and `MediaRecorder`.
- [ ] Export GIF, or MP4 via ffmpeg.wasm (heavier but impressive).
- [ ] Render exports frame by frame, not in real time, so they never drop frames.

**Done when:** you can post an animation made in your tool on social media.

---

## Milestone 5: shape morphing, the bridge to real inbetweening (3 to 4 weeks)

Up to now the same shape moves. Inbetweening in animation means one *drawing* turning into another. This is the first genuinely hard algorithmic problem.

- [ ] Add a "path" shape type made of bézier segments, so you can draw your own shapes.
- [ ] Morph between two paths with different numbers of points: resample both to the same count along their arc length, then find the best rotation of point correspondence.
- [ ] Let the user pin a few correspondence points by hand when automatic matching gets it wrong. (This "user-guided correspondence" idea comes back in milestone 7.)
- [ ] Freehand brush strokes as paths, so you can sketch two keyframes and morph between them.

**Done when:** you can sketch a simple face looking left and looking right and get passable inbetweens.

**Read:** Whited et al., "BetweenIT: An Interactive Tool for Tight Inbetweening" (Eurographics 2010); Igarashi et al., "As-Rigid-As-Possible Shape Manipulation" (SIGGRAPH 2005); look up how Flubber or similar SVG morphing libraries resample paths.

**Natural stopping point.** A polished version of milestones 0 to 5 is a strong creative-tools or front-end portfolio piece by itself. Deploy it (milestone 8) before continuing.

---

## Milestone 6: raster frames and pretrained ML (3 to 4 weeks)

Now support hand-drawn or imported image frames and generate inbetweens with a neural network.

- [ ] Image layers: import PNG frames into the timeline.
- [ ] Python backend in a `ml/` folder: FastAPI + PyTorch. An endpoint takes two frames and returns the middle one.
- [ ] Integrate RIFE first (fast, good weights available), then FILM. For N inbetweens, call it recursively on midpoints or use RIFE's arbitrary-timestep mode.
- [ ] Review UI: generated frames appear in a different color on the dope sheet, and you can accept, regenerate, or redraw each one. Never silently trust the model.
- [ ] Stretch: export the model to ONNX and run it in the browser with ONNX Runtime Web, so the deployed demo needs no server.

**Done when:** you can draw two keyframes of a simple cartoon, generate three inbetweens, and fix the bad one.

**Read:** RIFE (Huang et al., ECCV 2022) and FILM (Reda et al., ECCV 2022). You don't need to understand every equation; understand what optical flow is and why warping plus blending causes ghosting.

---

## Milestone 7: line art and anime (open-ended, research territory)

General video models struggle on line art because drawings are mostly empty paper. Pick **one** of these; each is a solid project on its own.

- **Benchmark:** evaluate RIFE, FILM, and AnimeInbet on a slice of ATD-12K or MixamoLine240 using Chamfer Distance, and write up where each fails. Honest, well-presented evaluation is impressive to ML interviewers.
- **Fine-tune:** fine-tune RIFE on ATD-12K and measure the improvement against the baseline.
- **Guided inbetweening:** reuse your milestone 5 correspondence pins as extra input to guide the model, the hybrid of classic and learned methods. Potentially novel; aim for a blog post or workshop paper.

**Read, in order:** AnimeInterp ("Deep Animation Video Interpolation in the Wild", CVPR 2021); Chen and Zwicker (ECCV 2022); AnimeInbet ("Deep Geometrized Cartoon Line Inbetweening", ICCV 2023); TPS-Inbetween (AAAI 2025); then skim the diffusion-based work (ToonCrafter, AniDoc, ToonComposer) to know where the field is heading.

---

## Milestone 8: ship and present (1 week, do it after milestone 2 and again at the end)

- [ ] Deploy the front end to GitHub Pages or Netlify (it's static files).
- [ ] README with a GIF at the top: an animation made in the tool, not a screenshot of the UI.
- [ ] Short write-up or blog post about one hard problem you solved (path correspondence, fixed-timestep playback, or model evaluation).
- [ ] Clean commit history and a test suite that runs in CI (GitHub Actions running `npm test`).

### Resume bullets to aim for

- Built a browser-based 2D animation tool with keyframe interpolation, custom easing curves, onion skinning, and an undoable editor (JavaScript, Canvas).
- Implemented arc-length path resampling and user-guided point correspondence for shape morphing between hand-drawn keyframes.
- Integrated RIFE frame interpolation via a FastAPI/PyTorch service; benchmarked against line-art-specific methods on ATD-12K using Chamfer Distance.

Write the bullet only once the work behind it exists.
