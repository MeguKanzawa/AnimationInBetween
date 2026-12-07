# Inbetween roadmap

Time estimates assume roughly 8 to 10 hours a week. Each milestone ends with something you can show, so the project is portfolio-ready at any point you stop.

**The plan changed after milestone 2.** The original order finished the vector animation tool first (animation principles, video export, shape morphing) and reached machine learning only at milestones 6 and 7. To learn ML sooner, the order is now:

1. Milestones 0 to 2: the engine and the editor (done).
2. Milestones 3 to 7: the ML track. Image layers, then a RIFE baseline, then line-art models, then training, then your own contribution.
3. **Deferred** (at the bottom): everything the shortcut skips. Each item names the milestone that calls it back.

**How the deferred work comes back:** every milestone ends with a **Revisit** line naming the deferred items that are due. A milestone isn't done until those items are done, or you've consciously deferred them again by writing a new due point next to them. Don't delete deferred items. Tick them where they are.

Rule of thumb, still: **finish and polish a milestone before starting the next.** A smaller project that works beats a bigger one that half works.

Diffusion models are out of scope for implementation. You'll still read about them (D5), so you know where the field is going.

---

## Done

### Milestone 0: starter

The keyframe engine with per-property tracks, easings (including CSS-style cubic béziers), canvas renderer, fixed-fps playback, onion skinning, "on twos" timing, a dope sheet, single-frame PNG export, and unit tests.

- [x] **Make the ball travel.** In `demo-scene.js`, give the ball `x` keyframes so it moves right as it bounces, and make the second bounce lower than the first.
- [x] **Add an easing.** Add `easeOutBounce` to `easing.js`, write a test for it, then use it on the box.
- [x] **Experiment from the console.**

### Milestone 1: engine depth

- [x] Easing curve editor: drag two bézier handles and see the curve. Stored as `ease: [x1, y1, x2, y2]`.
- [x] Shortest-path rotation option (so 350° to 10° turns 20°, not 340°).
- [x] More tests: edge cases like two keys on the same frame, a single key, negative frames.
- Perceptual color interpolation in OKLab: skipped, now in **D6**.

**Done when:** you can recreate any CSS animation timing by hand in your tool. Mostly true. CSS `steps()` timings aren't supported yet (**D6**).

### Milestone 2: a real editor

- [x] Click a shape on the canvas to select it (hit-testing in the shape's local space).
- [x] Undo and redo with the command pattern.
- [x] Drag to move, with handles for scale and rotation; moving a shape auto-keys the current frame.
- [x] Properties panel: x, y, scale, rotation, fill, and ease for the selected keyframe, with a preset dropdown and cubic-bezier handle fields.
- [x] Add and delete shapes and keyframes; drag keyframe diamonds along the dope sheet to retime.
- [x] Save and load `.json` files: a versioned format, checked on open, with unsaved-changes tracking and autosave.

**Done when:** a friend can animate a bouncing ball from an empty scene without help. **Not tested yet: see D0.**

---

## The ML track

### Milestone 3: image layers and PNG-sequence export (about 1 week)

Drawings go into the timeline as keyframes, and every frame can be exported. This is the canvas the models will paint into.

- [x] Export a PNG sequence as a zip. *Built (`src/zip.js`, `src/export.js`). Check it in the browser, then tick.*
- [ ] An image layer type, whose keys hold drawings (imported PNGs). Between two keys it holds the earlier drawing; that gap is what the models fill.
- [ ] Import drawings: a file picker, and dropping PNGs onto the dope sheet. One drawing per key.
- [ ] A place for generated frames: a layer can store frames between its keys that came from a model. They're drawn instead of the held drawing and stay empty until milestone 4.
- [ ] Save format version 2, with the images in the file (data URLs, or a zip holding the JSON and the PNGs). **Version 1 files must still open**; that's what `version` in `file-format.js` is for. Test both.

**Done when:** you import two drawings as keys on frames 1 and 9, play it (it holds), save, reopen, and export the PNG sequence.

**Revisit:** D0 (the friend test needs no code, so do it now) and the CI item in D1, so the tests guard the editor while your attention moves to Python.

### Milestone 4: Python backend with RIFE as the baseline (1 to 2 weeks)

RIFE is quick to set up, runs on your Mac, and gives you something to compare against. Every claim like "this works better on line art" needs a baseline behind it.

- [ ] `ml/` folder: FastAPI + PyTorch, with its own requirements file and README. Runs locally (PyTorch's `mps` device on Apple silicon, or the CPU).
- [ ] **One API for every model:** `POST /inbetween` takes two frames, the in-between times (like `[0.25, 0.5, 0.75]`) and a `model` name, and returns PNGs. Models live in a registry, so later ones plug in without changing the API or the editor.
- [ ] RIFE behind it. For several inbetweens, use its arbitrary-timestep mode or recurse on midpoints. Write down which one you use, because it changes the results you'll compare later.
- [ ] Editor: "Generate inbetweens" for the segment between two drawing keys. The results go into the generated-frames slot, shown in a different color on the dope sheet.
- [ ] Minimal review: accept or regenerate each generated frame. Never silently trust the model. (Redraw comes in D5.)
- [ ] **Freeze a baseline:** a small fixed set of your own drawing pairs, with RIFE's outputs and the exact settings kept in the repo (or a manifest of them). Every later model runs on exactly these inputs.

**Done when:** you draw two keyframes of a simple cartoon, generate three inbetweens with RIFE, and reject the bad one.

**Read:** RIFE (Huang et al., ECCV 2022). Understand what optical flow is, and why warping plus blending causes ghosting, especially on line art, which is mostly empty paper.

**Revisit:** D2 (video and GIF export). From here on you'll want to show results as moving side-by-side comparisons.

### Milestone 5: pretrained line-art models (2 to 3 weeks)

Run pretrained AnimeInterp and AnimeInbet on your own drawings, behind the same API as RIFE, so the tool can pick a model per segment.

- [ ] AnimeInterp behind the API.
- [ ] AnimeInbet behind the API, including converting raster line art into its point-graph input. The paper describes that step, so check the repository for their preprocessing code before writing your own.
- [ ] Choosing a model per segment in the editor (the API's `model` field).
- [ ] A compare view in the review UI: the same segment from each model, side by side.
- [ ] Keep notes on where each model fails on your drawings (broken thin lines, ghosting, parts that appear or vanish). They're the start of your write-up and of milestone 7.

**Practical notes:**

- Research code sometimes needs CUDA-only layers or old library versions. If a model won't run on the Mac, run its inference on the cloud GPU too.
- Check the licenses of the code, the weights and the datasets before you publish outputs or weights.

**Done when:** one segment, three models (RIFE, AnimeInterp, AnimeInbet), compared side by side in the editor.

**Read, in order:**

1. AnimeInterp ("Deep Animation Video Interpolation in the Wild", CVPR 2021)
2. Chen and Zwicker ("Improving the Perceptual Quality of 2D Animation Interpolation", ECCV 2022)
3. AnimeInbet ("Deep Geometrized Cartoon Line Inbetweening", ICCV 2023)

**Revisit:** FILM in D5, as a second general-purpose baseline (optional).

### Milestone 6: training (open-ended)

This is where your ML learning happens. Training needs a cloud GPU, but your Mac is fine for writing and debugging the code on tiny batches.

- [ ] **Evaluation before training.**
  - Implement Chamfer Distance (the line-art metric AnimeInbet reports) in `ml/eval/`, with tests on tiny made-up drawings where you know the answer.
  - Fix a held-out test split before training anything.
- [ ] **Reproduce the baselines** on that split: RIFE and the pretrained models. If your number for a pretrained model is far from its paper's, find out why before fine-tuning.
- [ ] **Fine-tune** a pretrained model on a slice of MixamoLine240 or ATD-12K.
  - Make it overfit about 10 examples first: if it can't, the training code is broken.
  - Debug on the Mac, then train on the cloud GPU.
- [ ] Log every run (config, data slice, git commit, metric), so any result can be reproduced.
- [ ] **Compare** against the RIFE baseline: same split, same metric, and if you can, several seeds.

**Done when:** you have a table of RIFE vs. pretrained vs. fine-tuned on the same test split, using Chamfer Distance, plus example frames where the fine-tuned model wins and where it loses.

**Read:** TPS-Inbetween (AAAI 2025), and skim the diffusion work in D5 to see where the field is going.

**Revisit:** from D1, the README GIF and the write-up (your evaluation is the natural topic); the ONNX stretch goal in D5.

### Milestone 7: your contribution, user-guided correspondence (open-ended)

Let the artist click matching points on the two drawings in the editor ("this hand here is that hand there"), and feed those pins into AnimeInbet's matching step. That combines your tool-building with the model in a way the papers don't, and it's the natural reason to revisit the shape-morphing work (D4).

- [ ] A pin UI in the editor: click a point on one drawing, then its match on the other. Pins belong to a segment and are saved in the file. (This was in old milestone 5.)
- [ ] Feed the pins into AnimeInbet's vertex matching, so pinned points are matched the way the artist said.
- [ ] Measure: with pins vs. without, on the failure cases from milestone 5. How many pins does a fix take?
- [ ] Write it up: a blog post, or a workshop paper if the results hold up.

**Done when:** a failure case from milestone 5 is fixed by a few pins, and you've measured it.

**Revisit:** D4. Classic pin-guided path morphing is the obvious comparison: on simple drawings, does it do as well as the model? D3 and the rest of D1 come after this milestone.

---

## Deferred: come back to these

Each item says when it's due. When you finish one, tick it here.

### D0: milestone 2's friend test. Due: end of milestone 3

- [ ] A friend animates a bouncing ball from an empty scene without help. Write down every hesitation, fix what confused them, and test with someone new.
- Expected stumbles:
  - auto-key (nothing on the stage says that dragging on another frame adds a key);
  - choosing the segment to ease;
  - the Easing panel showing a scale segment instead of the fall (see D6).

### D1: ship and present (was milestone 8). Due: CI at the end of milestone 3, the rest at the end of milestone 6, and again at the very end

- [ ] Test suite in CI (GitHub Actions running `npm test`; add the Python tests once `ml/` has them).
- [ ] Deploy the front end to GitHub Pages or Netlify. It's static files. The ML features need the backend, so show a clear message when it isn't running.
- [ ] README with a GIF at the top: an animation made in the tool, not a screenshot of the UI.
- [ ] A short write-up of one hard problem you solved (model evaluation is the natural topic now).
- [ ] Clean commit history.

### D2: video export (the rest of old milestone 4). Due: end of milestone 4

- [ ] Export WebM video with `canvas.captureStream()` and `MediaRecorder`.
- [ ] Export GIF, or MP4 via ffmpeg.wasm.
- [ ] Render every export frame by frame, not in real time, so it never drops frames. The PNG sequence already does; make video do it too.

**Done when:** you can post an animation made in your tool, or a model comparison, on social media.

### D3: animation principles (was milestone 3). Due: after milestone 7, or earlier if you want a stronger vector demo

- [ ] Motion paths: position follows a bézier curve, so things move in arcs. Show the path with a dot per frame; the dots' spacing is the timing, like an animator's spacing chart.
- [ ] Automatic squash and stretch from velocity, preserving area (scaleX = 1 / scaleY).
- [ ] Graph editor: each property's value over time, editable directly. This also fixes the per-property easing confusion in D6.
- [ ] Per-shape timing overrides (one character on twos, another on ones).

**Done when:** your bouncing ball moves forward in decaying arcs and looks noticeably better than a straight tween.

**Read:** *The Animator's Survival Kit* (Richard Williams): timing, spacing, and arcs.

### D4: shape morphing (was milestone 5, minus the pins, which moved to milestone 7). Due: during milestone 7, as its comparison

- [ ] A "path" shape type made of bézier segments, so you can draw your own shapes.
- [ ] Morph between two paths with different numbers of points: resample both to the same count along their arc length, then find the best rotation of point correspondence.
- [ ] Freehand brush strokes as paths, so you can sketch two keyframes and morph between them.

**Done when:** you sketch a simple face looking left and looking right and get passable inbetweens.

**Read:**

- Whited et al., "BetweenIT: An Interactive Tool for Tight Inbetweening" (Eurographics 2010)
- Igarashi et al., "As-Rigid-As-Possible Shape Manipulation" (SIGGRAPH 2005)
- How Flubber or similar SVG morphing libraries resample paths.

### D5: ML extras (from old milestones 6 and 7)

- [ ] FILM (Reda et al., ECCV 2022) as a second general-purpose baseline. *Due: milestone 5, optional.*
- [ ] Redraw a generated frame by hand in the review UI. *Due: when you have a drawing tool (D4), or by milestone 7.*
- [ ] Stretch: export a model to ONNX and run it in the browser with ONNX Runtime Web, so the deployed demo needs no server. *Due: end of milestone 6.*
- [ ] Skim the diffusion-based work (ToonCrafter, AniDoc, ToonComposer) to know where the field is heading. Reading only. *Due: milestone 6.*

### D6: small loose ends. Due: any time; clear them before D1's final ship

- [ ] Perceptual color interpolation in OKLab instead of RGB, compared side by side (old milestone 1).
- [ ] CSS `steps()` timings: support them, or document that they aren't supported (milestone 1's "done when").
- [ ] The Milestone 1 side-by-side check against real CSS animations.
- [ ] The Easing panel picks a segment from any two neighbouring keys, but each property is its own track: let it choose which property's segment to edit (or let the graph editor in D3 replace it).
- [ ] RESEARCH-PAPERS.md: fix the Chen & Zwicker link (arXiv 2111.12792).
- [ ] Read the OpenToonz and Pencil2D source for how they structure timelines and undo (milestone 2's reading).

---

## Resume bullets to aim for

- Built a browser-based 2D animation tool with keyframe interpolation, custom easing curves, onion skinning, an undoable editor, and versioned save files (JavaScript, Canvas).
- Built a model-agnostic inbetweening service (FastAPI, PyTorch) serving RIFE, AnimeInterp and AnimeInbet, integrated into the editor with per-segment model choice and frame review.
- Fine-tuned a line-art inbetweening model on MixamoLine240/ATD-12K and evaluated it against a RIFE baseline with Chamfer Distance on a held-out split.
- Designed user-guided correspondence: artist-placed pins fed into AnimeInbet's matching step, fixing failure cases the automatic matching gets wrong.

Write the bullet only once the work behind it exists.
