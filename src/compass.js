import { Vector3 } from 'three';

const axes = [
  ['X', '#c43232', new Vector3(1, 0, 0)],
  ['Y', '#178145', new Vector3(0, 1, 0)],
  ['Z', '#116eba', new Vector3(0, 0, 1)],
];

export function compassDirections(cameraRotation) {
  const inverse = cameraRotation.clone().invert();
  const ends = [];
  for (const [label, color, axis] of axes) {
    const direction = axis.clone().applyQuaternion(inverse);
    for (const sign of [-1, 1]) {
      ends.push({
        label: sign > 0 ? label : '-' + label,
        color, positive: sign > 0,
        x: sign * direction.x, y: -sign * direction.y, depth: sign * direction.z,
      });
    }
  }
  return ends.sort((a, b) => a.depth - b.depth);
}

export function createCompass(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 108, 108);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let lastRotation;
  return (rotation) => {
    if (lastRotation?.equals(rotation)) return;
    lastRotation = rotation.clone();
    ctx.clearRect(-54, -54, 108, 108);
    const ends = compassDirections(rotation);
    for (const end of ends) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(end.x * 40, end.y * 40);
      ctx.strokeStyle = end.color;
      ctx.lineWidth = end.positive ? 2.5 : 1.5;
      ctx.setLineDash(end.positive ? [] : [3, 3]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Hide the farther label when two axes line up in a standard view.
    ends.forEach((end, i) => {
      if (ends.slice(i + 1).some(other => Math.hypot(end.x - other.x, end.y - other.y) < 0.48)) return;
      const { x, y, positive, color, label } = end;
      ctx.beginPath();
      ctx.arc(x * 40, y * 40, positive ? 11 : 9, 0, 2 * Math.PI);
      ctx.fillStyle = positive ? color : 'white';
      ctx.fill();
      ctx.strokeStyle = positive ? 'white' : color;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.fillStyle = positive ? 'white' : color;
      ctx.font = positive ? 'bold 12px sans-serif' : 'bold 10px sans-serif';
      ctx.fillText(label, x * 40, y * 40 + 0.5);
    });
  };
}
