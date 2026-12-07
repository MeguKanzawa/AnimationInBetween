// Edit commands for the undo history (see history.js).
//
// A command only knows how to apply and reverse one edit. It never touches the history;
// the caller hands it over: history.run(editShape(...)).
//
// These are snapshot commands: they copy a shape's keyframes before and after the edit,
// and undo/redo just put the right copy back. One command then covers every kind of
// keyframe edit (auto-key, properties, easing, deleting or retiming keys), with no
// hand-written undo logic to get wrong.

// Keyframes are plain data, so a JSON round trip is a full deep copy.
// (structuredClone would also work, but only from Node 17.)
export const copyKeyframes = (keys) => JSON.parse(JSON.stringify(keys));

// Shapes are looked up by id every time, not held as objects: loading a scene
// replaces the shape objects, but ids stay the same.
function findShape(scene, shapeId) {
  const shape = scene.shapes.find((s) => s.id === shapeId);
  if (!shape) throw new Error(`No shape with id "${shapeId}"`);
  return shape;
}

// Replaces the contents of the shape's keyframe array with a fresh copy of `keys`.
// In place, so anything holding the array itself still sees the change. Always a copy,
// so a later edit can never change the snapshot and break the next undo.
function restore(shape, keys) {
  shape.keyframes.splice(0, shape.keyframes.length, ...copyKeyframes(keys));
}

// ---- Shape commands --------------------------------------------------------------
// editShape and snapshotEdit only swap one shape's keyframes. Adding or deleting a shape
// changes scene.shapes itself, so these two edit the array. Shapes are plain data, so a
// JSON round trip copies one completely.
const copyShape = (shape) => JSON.parse(JSON.stringify(shape));

// Adds `shape` on top of the others (last in the array = drawn last).
// The scene always gets a fresh copy, on the first do() and on every redo: the caller's
// object and the saved copy never end up in the scene, so later edits can't change them.
export function addShape(scene, shape) {
  const saved = copyShape(shape);
  return {
    label: `Add ${saved.name}`,
    shapeId: saved.id,
    do() {
      scene.shapes.push(copyShape(saved));
    },
    undo() {
      const i = scene.shapes.findIndex((s) => s.id === saved.id);
      if (i >= 0) scene.shapes.splice(i, 1);
    },
  };
}

// Removes a shape. Undo puts it back at the SAME index, not on top: the array order is the
// drawing order, so a deleted floor must come back behind the ball.
export function deleteShape(scene, shapeId) {
  let index = -1;
  let saved = null;
  return {
    label: 'Delete shape',
    shapeId,
    do() {
      index = scene.shapes.indexOf(findShape(scene, shapeId));
      saved = copyShape(scene.shapes[index]);
      scene.shapes.splice(index, 1);
    },
    undo() {
      scene.shapes.splice(index, 0, copyShape(saved));
    },
  };
}

// A new edit: `mutate(shape)` changes the shape's keyframes using the normal edit code,
// e.g. (shape) => setKeyframe(shape, 12, { y: 300 }).
// The first do() runs `mutate` and takes the snapshots; redo restores the "after"
// snapshot instead of running `mutate` again, so it gives exactly the same result.
export function editShape(scene, shapeId, label, mutate) {
  let before = null;
  let after = null;
  return {
    label,
    shapeId,
    do() {
      const shape = findShape(scene, shapeId);
      if (after) {
        restore(shape, after);
        return;
      }
      before = copyKeyframes(shape.keyframes);
      mutate(shape);
      after = copyKeyframes(shape.keyframes);
    },
    undo() {
      restore(findShape(scene, shapeId), before);
    },
  };
}

// An edit that already happened, like a drag that updated the scene live. The caller
// takes `before` when the drag starts and `after` when it ends, then uses
// history.record(...) rather than run, so the edit isn't applied twice.
export function snapshotEdit(scene, shapeId, label, before, after) {
  const beforeCopy = copyKeyframes(before);
  const afterCopy = copyKeyframes(after);
  return {
    label,
    shapeId,
    do() {
      restore(findShape(scene, shapeId), afterCopy);
    },
    undo() {
      restore(findShape(scene, shapeId), beforeCopy);
    },
  };
}
