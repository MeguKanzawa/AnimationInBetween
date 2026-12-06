import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory } from '../src/history.js';

// A fake command that writes to a log, so these tests are about the history only,
// not about scenes. `state` is a list of the edits currently applied.
function fakeCommand(name, state, log) {
  return {
    do() {
      state.push(name);
      log.push(`do ${name}`);
    },
    undo() {
      assert.equal(state.pop(), name, `undid ${name}, but it wasn't the latest edit`);
      log.push(`undo ${name}`);
    },
  };
}

test('undo and redo go in the right order', () => {
  const history = createHistory();
  const state = [];
  const log = [];
  history.run(fakeCommand('A', state, log));
  history.run(fakeCommand('B', state, log));
  assert.deepEqual(state, ['A', 'B']);

  history.undo(); // newest first
  history.undo();
  assert.deepEqual(state, []);

  history.redo(); // oldest undone first
  assert.deepEqual(state, ['A']);
  assert.deepEqual(log, ['do A', 'do B', 'undo B', 'undo A', 'do A']);
});

test('undo and redo with nothing to do return false and change nothing', () => {
  const history = createHistory();
  assert.equal(history.undo(), false);
  assert.equal(history.redo(), false);
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test('a new edit after an undo clears redo', () => {
  const history = createHistory();
  const state = [];
  const log = [];
  history.run(fakeCommand('A', state, log));
  history.undo();
  assert.equal(history.canRedo, true);

  history.run(fakeCommand('B', state, log));
  assert.equal(history.canRedo, false);
  assert.equal(history.redo(), false);
  assert.deepEqual(state, ['B']);
});

test('record remembers an edit without applying it again', () => {
  const history = createHistory();
  const state = [];
  const log = [];
  const cmd = fakeCommand('drag', state, log);
  cmd.do(); // the edit already happened live, like a drag
  history.record(cmd);
  assert.deepEqual(log, ['do drag']); // not applied a second time

  history.undo();
  assert.deepEqual(state, []);
});

test('canUndo and canRedo follow the stacks', () => {
  const history = createHistory();
  const state = [];
  history.run(fakeCommand('A', state, []));
  assert.equal(history.canUndo, true);
  assert.equal(history.canRedo, false);
  history.undo();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, true);
});

test('clear empties both stacks', () => {
  const history = createHistory();
  const state = [];
  history.run(fakeCommand('A', state, []));
  history.run(fakeCommand('B', state, []));
  history.undo();
  history.clear();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test('two histories do not share stacks', () => {
  const a = createHistory();
  const b = createHistory();
  a.run(fakeCommand('A', [], []));
  assert.equal(b.canUndo, false);
});

test('undo and redo return the command they applied', () => {
  const history = createHistory();
  const cmd = fakeCommand('A', [], []);
  history.run(cmd);
  assert.equal(history.undo(), cmd);
  assert.equal(history.redo(), cmd);
});
