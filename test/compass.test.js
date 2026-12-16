import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { compassDirections } from '../src/compass.js';

test('compass projects world axes in screen coordinates and sorts by depth', () => {
  const rotation = new Quaternion();
  const top = compassDirections(rotation);
  assert.equal(top.length, 6);
  assert.equal(top[0].label, '-Z');
  assert.equal(top.at(-1).label, 'Z');
  assert.equal(top.find(d => d.label === 'X').x, 1);
  assert.equal(top.find(d => d.label === 'Y').y, -1);
  rotation.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  const front = compassDirections(rotation);
  assert.equal(front.at(-1).label, '-Y');
  assert.ok(front.find(d => d.label === 'Z').y < -0.999);
  assert.ok(rotation.x > 0);
});
