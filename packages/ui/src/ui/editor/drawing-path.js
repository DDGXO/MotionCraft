export const rounded = (value) => Math.round(value * 100) / 100;

export function simplifyPolyline(points, tolerance) {
  if (!points || points.length <= 2) return points || [];
  const start = points[0];
  const end = points[points.length - 1];
  const spanX = end.x - start.x;
  const spanY = end.y - start.y;
  const spanLengthSquared = spanX * spanX + spanY * spanY;
  let farthestIndex = 0;
  let farthestDistance = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    let distance;
    if (spanLengthSquared === 0) {
      distance = Math.hypot(point.x - start.x, point.y - start.y);
    } else {
      const projection = Math.max(0, Math.min(1,
        ((point.x - start.x) * spanX + (point.y - start.y) * spanY) / spanLengthSquared));
      distance = Math.hypot(
        point.x - (start.x + projection * spanX),
        point.y - (start.y + projection * spanY),
      );
    }
    if (distance > farthestDistance) {
      farthestDistance = distance;
      farthestIndex = index;
    }
  }
  if (farthestDistance <= tolerance) return [start, end];
  const before = simplifyPolyline(points.slice(0, farthestIndex + 1), tolerance);
  const after = simplifyPolyline(points.slice(farthestIndex), tolerance);
  return before.slice(0, -1).concat(after);
}

export function smoothingTolerance(amount) {
  return 0.5 + (amount / 100) * 3.5;
}

export function polylineToPathCommands(points, closed) {
  if (!points || points.length === 0) return [];
  const [first] = points;
  if (points.length === 1) return [['M', first.x, first.y], ['L', first.x + 0.1, first.y]];
  if (points.length === 2) return [['M', first.x, first.y], ['L', points[1].x, points[1].y]];

  const commands = [['M', first.x, first.y]];
  const count = points.length;
  const segments = closed ? count : count - 1;
  const at = (index) => points[(index + count) % count];
  for (let index = 0; index < segments; index += 1) {
    const previous = at(index - 1);
    const current = at(index);
    const next = at(index + 1);
    const following = at(index + 2);
    const beforeCurrent = closed || index > 0 ? previous : current;
    const afterNext = closed || index + 1 < count - 1 ? following : next;
    commands.push([
      'C',
      rounded(current.x + (next.x - beforeCurrent.x) / 6),
      rounded(current.y + (next.y - beforeCurrent.y) / 6),
      rounded(next.x - (afterNext.x - current.x) / 6),
      rounded(next.y - (afterNext.y - current.y) / 6),
      rounded(next.x),
      rounded(next.y),
    ]);
  }
  if (closed) commands.push(['Z']);
  return commands;
}

export function shiftCommands(commands, offsetX, offsetY) {
  return commands.map((command) => {
    if (command[0] === 'M' || command[0] === 'L') {
      return [command[0], rounded(command[1] - offsetX), rounded(command[2] - offsetY)];
    }
    if (command[0] === 'C') {
      return [
        'C',
        rounded(command[1] - offsetX), rounded(command[2] - offsetY),
        rounded(command[3] - offsetX), rounded(command[4] - offsetY),
        rounded(command[5] - offsetX), rounded(command[6] - offsetY),
      ];
    }
    return command;
  });
}
