import test from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, namesAfterRemoval } from '../src/history.js';

test('redo restores the empty scene after deleting the last object', () => {
  const history = createHistory();
  const before = { geometry: {}, names: ['Base'], fileName: 'base.stl', guides: { edges: [] } };
  const empty = { geometry: null, names: [] };
  history.begin(before, 'delete');
  history.commit();
  const undo = history.step(history.undo, empty);
  assert.deepEqual(undo, { ...before, action: 'delete' });
  assert.deepEqual(history.step(history.redo, undo), { ...empty, action: 'delete' });
  assert.deepEqual(history.step(history.undo, empty), undo);
});

test('failed edits retain redo, committed branches discard it and history stays bounded', () => {
  const history = createHistory(2);
  const disposed = [];
  const state = (n) => ({ geometry: { dispose: () => disposed.push(n) } });
  for (const n of [1, 2, 3]) {
    history.begin(state(n), n);
    history.commit();
  }
  assert.deepEqual(disposed, [1]);
  const before = history.step(history.undo, state(4));
  history.begin(before, 'failed');
  assert.equal(history.cancel().geometry, before.geometry);
  assert.equal(history.redo.length, 1);
  history.begin(before, 'replacement');
  history.commit();
  assert.equal(history.redo.length, 0);
  assert.deepEqual(disposed, [1, 4]);
  history.clear();
  assert.deepEqual(disposed, [1, 4, 2, 3]);
});

test('names follow surviving bodies, deleted faces and appended Shorten replacement', () => {
  const items = [{ name: 'Base', triangles: [0, 1] }, { name: 'Cover', triangles: [2, 3] }];
  assert.deepEqual(namesAfterRemoval(items, [0, 1]), ['Cover']);
  assert.deepEqual(namesAfterRemoval(items, [1]), ['Base', 'Cover']);
  assert.deepEqual(namesAfterRemoval(items, [0, 1], 'Base'), ['Cover', 'Base']);
});
