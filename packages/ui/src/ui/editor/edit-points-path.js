export function computePathBounds(commands) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const include = (x, y) => {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  };

  let cursorX = 0;
  let cursorY = 0;
  commands.forEach((command) => {
    if (command[0] === 'M' || command[0] === 'L') {
      cursorX = command[1];
      cursorY = command[2];
      include(cursorX, cursorY);
    } else if (command[0] === 'C') {
      const [, firstControlX, firstControlY, secondControlX, secondControlY, endX, endY] = command;
      for (let step = 0; step <= 16; step += 1) {
        const t = step / 16;
        const remaining = 1 - t;
        include(
          remaining ** 3 * cursorX
            + 3 * remaining ** 2 * t * firstControlX
            + 3 * remaining * t ** 2 * secondControlX
            + t ** 3 * endX,
          remaining ** 3 * cursorY
            + 3 * remaining ** 2 * t * firstControlY
            + 3 * remaining * t ** 2 * secondControlY
            + t ** 3 * endY,
        );
      }
      cursorX = endX;
      cursorY = endY;
    }
  });

  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    return { minX: -50, minY: -50, maxX: 50, maxY: 50, cx: 0, cy: 0, hx: 50, hy: 50, w: 100, h: 100 };
  }
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  return {
    minX: left,
    minY: top,
    maxX: right,
    maxY: bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
    hx: width / 2,
    hy: height / 2,
    w: width,
    h: height,
  };
}

function segmentCommand(from, to) {
  if (from.type !== 'curved' && to.type !== 'curved') return ['L', to.x, to.y];
  return [
    'C',
    from.out ? from.out[0] : from.x,
    from.out ? from.out[1] : from.y,
    to.in ? to.in[0] : to.x,
    to.in ? to.in[1] : to.y,
    to.x,
    to.y,
  ];
}

export function pointsToCommands(points, isClosed) {
  if (!points || points.length === 0) return [];
  const commands = [['M', points[0].x, points[0].y]];
  for (let index = 1; index < points.length; index += 1) {
    commands.push(segmentCommand(points[index - 1], points[index]));
  }
  if (isClosed && points.length > 2) {
    commands.push(segmentCommand(points[points.length - 1], points[0]));
    commands.push(['Z']);
  }
  return commands;
}

export function commandsToPoints(commands) {
  const points = [];
  let isClosed = false;
  let previous = null;
  commands.forEach((command) => {
    if (command[0] === 'M' || command[0] === 'L') {
      previous = {
        x: command[1],
        y: command[2],
        type: 'corner',
        in: [command[1], command[2]],
        out: [command[1], command[2]],
      };
      points.push(previous);
    } else if (command[0] === 'C') {
      const [, outX, outY, inX, inY, x, y] = command;
      if (previous) {
        previous.type = 'curved';
        previous.out = [outX, outY];
      }
      previous = {
        x,
        y,
        type: 'curved',
        in: [inX, inY],
        out: [x + (x - inX), y + (y - inY)],
      };
      points.push(previous);
    } else if (command[0] === 'Z') {
      isClosed = true;
    }
  });
  return { points, isClosed };
}

function cornerAnchor(x, y) {
  return { x, y, type: 'corner', in: null, out: null };
}

export function defaultPointsForLayer(layer) {
  const shapeKind = String(layer.shapeType || '').split('.').pop();
  const halfWidth = ((layer.size && layer.size.value && layer.size.value[0]) || 100) / 2;
  const halfHeight = ((layer.size && layer.size.value && layer.size.value[1]) || 100) / 2;

  if (shapeKind === 'circle' || shapeKind === 'ellipse') {
    const handleX = halfWidth * 0.551915;
    const handleY = halfHeight * 0.551915;
    return {
      isClosed: true,
      points: [
        { x: 0, y: -halfHeight, type: 'curved', in: [-handleX, -halfHeight], out: [handleX, -halfHeight] },
        { x: halfWidth, y: 0, type: 'curved', in: [halfWidth, -handleY], out: [halfWidth, handleY] },
        { x: 0, y: halfHeight, type: 'curved', in: [handleX, halfHeight], out: [-handleX, halfHeight] },
        { x: -halfWidth, y: 0, type: 'curved', in: [-halfWidth, handleY], out: [-halfWidth, -handleY] },
      ],
    };
  }

  if (shapeKind === 'star') {
    const outerRadius = Math.max(halfWidth, halfHeight);
    const innerRadius = outerRadius * 0.5;
    const points = [];
    for (let spike = 0; spike < 5; spike += 1) {
      const outerAngle = (spike * 2 * Math.PI) / 5 - Math.PI / 2;
      const innerAngle = outerAngle + Math.PI / 5;
      points.push(cornerAnchor(
        Math.round(outerRadius * Math.cos(outerAngle)),
        Math.round(outerRadius * Math.sin(outerAngle)),
      ));
      points.push(cornerAnchor(
        Math.round(innerRadius * Math.cos(innerAngle)),
        Math.round(innerRadius * Math.sin(innerAngle)),
      ));
    }
    return { isClosed: true, points };
  }

  if (shapeKind === 'triangle') {
    return {
      isClosed: true,
      points: [
        cornerAnchor(0, -halfHeight),
        cornerAnchor(halfWidth, halfHeight),
        cornerAnchor(-halfWidth, halfHeight),
      ],
    };
  }

  return {
    isClosed: true,
    points: [
      cornerAnchor(-halfWidth, -halfHeight),
      cornerAnchor(halfWidth, -halfHeight),
      cornerAnchor(halfWidth, halfHeight),
      cornerAnchor(-halfWidth, halfHeight),
    ],
  };
}
