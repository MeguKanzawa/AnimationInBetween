# Inbetween

A tool for generating the frames between animation keyframes, starting with simple shapes and growing toward hand-drawn and anime-style line art. See [ROADMAP.md](ROADMAP.md) for the plan.

## Run it

No build step or dependencies. ES modules don't load from `file://`, so serve the folder locally:

```bash
cd AnimationInBetween
python3 -m http.server 8000     # or: npm start
```

Open http://localhost:8000. Run the tests (needs Node 18 or newer):

```bash
npm test
```

## How it fits together

```
index.html            page shell
styles.css            light-table styling, light and dark themes
src/
  easing.js           easing curves: how motion accelerates and decelerates
  interpolate.js      the inbetweening engine: any property, any frame
  scene.js            data model: scenes, shapes, keyframes, save and load
  renderer.js         draws a frame to a canvas, plus onion skins
  playback.js         plays frames at a fixed fps regardless of monitor refresh rate
  dopesheet.js        timeline grid showing keyframes per shape
  demo-scene.js       the bouncing ball and flipping box
  main.js             wires everything to the page
tests/                unit tests for the engine (node:test, no libraries)
```

The key idea: each shape has keyframes, and each keyframe sets only some properties. Every property is its own track, so `sampleShape(shape, frame)` asks each track for its value by finding the keys on either side of the frame and blending them with the starting key's easing. Read `src/interpolate.js` first; it's about 80 lines.

## First exercises

Do these before starting milestone 1. They make you touch every part of the code.

1. **Make the ball travel.** In `demo-scene.js`, give the ball `x` keyframes so it moves right as it bounces, and make the second bounce lower than the first. Then decide what to do about the loop (stop looping, or bring it back).
2. **Add an easing.** Add `easeOutBounce` to `easing.js`, write a test for it, then use it on the box.
3. **Experiment from the console.** Open dev tools and try:
   ```js
   const ball = inbetween.scene.shapes[1];
   inbetween.setKeyframe(ball, 30, { fill: '#3e9ccc' });
   inbetween.refresh();
   ```

## Keyboard

Space plays and pauses. Left and right arrows (or `,` and `.`) step one frame. Home jumps to frame 1.
