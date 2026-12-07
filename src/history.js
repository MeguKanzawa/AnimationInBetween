// Undo and redo with the command pattern.
//
// A command is any object with do() and undo(). The history doesn't know what an edit
// is; it only keeps two stacks and calls those two methods in the right order.
//
//   done:   commands that have been applied, newest last. undo() takes from here.
//   undone: commands that were undone, newest last. redo() takes from here.

export function createHistory() {
  // Inside the function, not at the top of the module, so every history (and every
  // test) gets its own stacks instead of sharing one global pair.
  const done = [];
  const undone = [];

  return {
    // Apply a new edit and remember it.
    run(cmd) {
      cmd.do();
      this.record(cmd);
    },

    // Remember an edit that has already been applied (like a drag that updated the
    // scene live), without applying it a second time.
    record(cmd) {
      done.push(cmd);
      // A new edit starts a new timeline: whatever was undone can't be redone anymore.
      undone.length = 0;
    },

    // Returns the command it undid (so the caller can show where the edit was),
    // or false when there's nothing to undo, so callers can skip the redraw.
    undo() {
      const cmd = done.pop();
      if (!cmd) return false;
      cmd.undo();
      undone.push(cmd);
      return cmd;
    },

    redo() {
      const cmd = undone.pop();
      if (!cmd) return false;
      cmd.do();
      done.push(cmd);
      return cmd;
    },

    // For loading a file or starting a new scene: old commands point at shapes that are gone.
    clear() {
      done.length = 0;
      undone.length = 0;
    },

    get canUndo() {
      return done.length > 0;
    },

    get canRedo() {
      return undone.length > 0;
    },

    // The most recent applied command (null at the start). For "unsaved changes": remember
    // it when saving, and the scene is unchanged exactly when it's still the same command.
    // That also makes undoing back to the saved state count as unchanged, like real editors.
    get current() {
      return done[done.length - 1] ?? null;
    },
  };
}
