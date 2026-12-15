import * as THREE from 'three';
// Use the same constrained triangulator shipped with the CSG splitter.
import cdt2d from 'three-bvh-csg/src/libs/cdt2d.js';

const edgeKey = (a, b) => a < b ? a + ':' + b : b + ':' + a;

// Both profiles must have the same vertices along shared edges. Split at
// crossings and at endpoints lying inside a longer edge, including T-junctions.
function intersectProfiles(edges, points, addPoint, epsilon) {
  const active = new Set();
  for (const edge of edges) {
    const a = points[edge.a];
    const b = points[edge.b];
    edge.left = Math.min(a.x, b.x);
    edge.right = Math.max(a.x, b.x);
    edge.bottom = Math.min(a.y, b.y);
    edge.top = Math.max(a.y, b.y);
  }
  for (const first of edges.sort((a, b) => a.left - b.left)) {
    const a = points[first.a];
    const ab = points[first.b].clone().sub(a);
    for (const second of active) {
      if (second.right < first.left - epsilon) {
        active.delete(second);
        continue;
      }
      if (first.side === second.side || second.top < first.bottom - epsilon
        || first.top < second.bottom - epsilon) continue;
      const c = points[second.a];
      const cd = points[second.b].clone().sub(c);
      const ac = c.clone().sub(a);
      const det = ab.cross(cd);
      if (Math.abs(det) > 1e-12 * ab.length() * cd.length()) {
        const t = ac.cross(cd) / det;
        const u = ac.cross(ab) / det;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
          const id = addPoint(a.clone().addScaledVector(ab, t));
          first.nodes.add(id);
          second.nodes.add(id);
        }
      }
      for (const [edge, start, dir, other] of [[first, a, ab, second], [second, c, cd, first]]) {
        for (const id of [other.a, other.b]) {
          const v = points[id].clone().sub(start);
          if (v.dot(dir) > 0 && v.dot(dir) < dir.lengthSq()
            && Math.abs(dir.cross(v)) <= epsilon * dir.length()) edge.nodes.add(id);
        }
      }
    }
    active.add(first);
  }
}

// Propagate two inside/outside bits across the constrained triangulation.
// Crossing a rim toggles just its side. Nested holes therefore need no special
// handling and shared material (mask 3) never gets an internal cap.
function classifyCells(points, constraints) {
  const cells = cdt2d(points.map(({ x, y }) => [x, y]),
    Array.from(constraints.values(), ({ a, b }) => [a, b]));
  const adjacency = cells.map(() => []);
  const pending = new Map();
  const matched = new Set();
  cells.forEach((cell, index) => {
    for (let j = 0; j < 3; j++) {
      const key = edgeKey(cell[j], cell[(j + 1) % 3]);
      const mask = constraints.get(key)?.mask ?? 0;
      if (mask) matched.add(key);
      if (!pending.has(key)) {
        pending.set(key, index);
      } else {
        const other = pending.get(key);
        adjacency[other].push([index, mask]);
        adjacency[index].push([other, mask]);
        pending.delete(key);
      }
    }
  });
  if (matched.size !== constraints.size) return null;
  const stack = Array.from(pending, ([key, i]) => [i, constraints.get(key)?.mask ?? 0]);
  const masks = new Array(cells.length);
  while (stack.length) {
    const [i, mask] = stack.pop();
    if (masks[i] !== undefined) {
      if (masks[i] !== mask) return null;
      continue;
    }
    masks[i] = mask;
    for (const [next, toggle] of adjacency[i]) stack.push([next, mask ^ toggle]);
  }
  return { cells, masks };
}

// A cut triangle with an exposed rim has one edge on the plane. Rebuild that
// triangle as a fan when the opposite rim introduces extra subdivision points.
export function sealCutProfiles(halves, axis, plane, epsilon) {
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  const points = [];
  const byCell = new Map();
  function addPoint(p) {
    const x = Math.floor(p.x / epsilon);
    const y = Math.floor(p.y / epsilon);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const id = byCell.get((x + dx) + ':' + (y + dy));
        if (id !== undefined && points[id].distanceToSquared(p) <= epsilon ** 2) return id;
      }
    }
    byCell.set(x + ':' + y, points.length);
    points.push(p);
    return points.length - 1;
  }

  const profiles = halves.map(({ positions, side }) => {
    const edges = new Map();
    const ids = new Map();
    for (let i = 0; i < positions.length; i += 3) {
      if (Math.abs(positions[i + axis] - plane) <= epsilon) {
        ids.set(i, addPoint(new THREE.Vector2(positions[i + u], positions[i + v])));
      }
    }
    for (const [i, a] of ids) {
      const j = i % 9 === 6 ? i - 6 : i + 3;
      if (!ids.has(j)) continue;
      const b = ids.get(j);
      if (a === b) continue;
      const key = edgeKey(a, b);
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, { a, b, side, offset: i, nodes: new Set([a, b]) });
    }
    return { edges, ids, positions, side, capTriangles: 0, capLoops: 0 };
  });
  const edges = profiles.flatMap((p) => Array.from(p.edges.values()));
  if (profiles.length > 1) intersectProfiles(edges, points, addPoint, epsilon);
  const constraints = new Map();
  const output = [];
  function append(id) {
    const index = output.length;
    output[index + axis] = plane;
    output[index + u] = points[id].x;
    output[index + v] = points[id].y;
  }

  for (const profile of profiles) {
    const { ids, positions, side } = profile;
    const fans = new Map();
    const neighbors = new Map();
    for (const { a, b, nodes, offset } of profile.edges.values()) {
      for (const [start, end] of [[a, b], [b, a]]) {
        if (!neighbors.has(start)) neighbors.set(start, []);
        neighbors.get(start).push(end);
      }
      const order = [...nodes].sort((i, j) =>
        points[a].distanceToSquared(points[i]) - points[a].distanceToSquared(points[j]));
      for (let k = 1; k < order.length; k++) {
        const key = edgeKey(order[k - 1], order[k]);
        const mask = (constraints.get(key)?.mask ?? 0) | side;
        constraints.set(key, { a: order[k - 1], b: order[k], mask });
      }
      if (order.length > 2) fans.set(offset - offset % 9, { offset, order });
    }
    const seen = new Set();
    for (const start of neighbors.keys()) {
      if (seen.has(start)) continue;
      profile.capLoops++;
      const stack = [start];
      while (stack.length) {
        const i = stack.pop();
        if (seen.has(i)) continue;
        seen.add(i);
        const next = neighbors.get(i);
        if (next.length !== 2) return null;
        stack.push(next[0], next[1]);
      }
    }
    const copyVertex = (i) => {
      if (ids.has(i)) append(ids.get(i));
      else output.push(positions[i], positions[i + 1], positions[i + 2]);
    };
    for (let i = 0; i < positions.length; i += 9) {
      const fan = fans.get(i);
      if (!fan) {
        copyVertex(i);
        copyVertex(i + 3);
        copyVertex(i + 6);
      } else {
        for (let k = 1; k < fan.order.length; k++) {
          append(fan.order[k - 1]);
          append(fan.order[k]);
          copyVertex(i + (fan.offset - i + 6) % 9);
        }
      }
    }
  }

  if (constraints.size) {
    const result = classifyCells(points, constraints);
    if (!result) return null;
    for (let i = 0; i < result.cells.length; i++) {
      const mask = result.masks[i];
      if (mask !== 1 && mask !== 2) continue;
      const [a, b, c] = result.cells[i];
      append(a);
      append(mask === 1 ? b : c);
      append(mask === 1 ? c : b);
      profiles.find((p) => p.side === mask).capTriangles++;
    }
  }
  return { positions: output, profiles };
}
