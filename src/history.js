// A pending edit does not invalidate Redo or evict the oldest undo entry
// until the geometry has actually been installed.
export function createHistory(limit = 30) {
  const undo = [];
  const redo = [];
  let pending = null;
  const dispose = (entries) => {
    for (const entry of entries) entry.geometry?.dispose();
    entries.length = 0;
  };
  return {
    undo,
    redo,
    begin(state, action) {
      if (pending) throw new Error('Unfinished model edit');
      pending = { ...state, action };
    },
    commit() {
      if (!pending) return;
      undo.push(pending);
      pending = null;
      if (undo.length > limit) undo.shift().geometry?.dispose();
      dispose(redo);
    },
    cancel() {
      const state = pending;
      pending = null;
      return state;
    },
    step(source, current) {
      if (pending || !source.length) return null;
      const destination = source === undo ? redo : undo;
      const state = source.pop();
      destination.push({ ...current, action: state.action });
      return state;
    },
    clear() {
      pending?.geometry?.dispose();
      pending = null;
      dispose(undo);
      dispose(redo);
    },
  };
}

// Removing triangles compacts the remaining mesh in source order. Shorten
// appends its replacement *after* that remainder.
export function namesAfterRemoval(items, removed, replacementName) {
  const deleted = new Set(removed);
  const names = items
    .filter((item) => item.triangles.some((index) => !deleted.has(index)))
    .map((item) => item.name);
  if (replacementName) names.push(replacementName);
  return names;
}
