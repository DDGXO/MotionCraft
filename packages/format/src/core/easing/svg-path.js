import { directChildren, readHexColor } from './easing-values.js';

const pathTokenPattern = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;

function readPathCommands(pathData) {
  const commands = [];
  if (!pathData) return commands;
  const tokens = [];
  pathTokenPattern.lastIndex = 0;
  let match = pathTokenPattern.exec(pathData);
  while (match !== null) {
    tokens.push(match[1] ? match[1] : parseFloat(match[2]));
    match = pathTokenPattern.exec(pathData);
  }
  const argumentCounts = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
  let cursor = 0;
  let currentCommand = null;
  let previousKind = '';
  let pointX = 0;
  let pointY = 0;
  let subpathX = 0;
  let subpathY = 0;
  let controlX = 0;
  let controlY = 0;
  const takeNumber = () => (typeof tokens[cursor] === 'number' ? tokens[cursor++] : 0);
  const place = (relative, baseX, baseY, rawX, rawY) => [
    relative ? baseX + rawX : rawX,
    relative ? baseY + rawY : rawY
  ];
  const quadraticAsCubic = (quadX, quadY, endX, endY) => {
    commands.push([
      'C',
      pointX + (2 / 3) * (quadX - pointX),
      pointY + (2 / 3) * (quadY - pointY),
      endX + (2 / 3) * (quadX - endX),
      endY + (2 / 3) * (quadY - endY),
      endX,
      endY
    ]);
    controlX = quadX;
    controlY = quadY;
    pointX = endX;
    pointY = endY;
  };

  while (cursor < tokens.length) {
    if (typeof tokens[cursor] === 'string') {
      currentCommand = tokens[cursor++];
    } else if (currentCommand) {
      if (currentCommand === 'M') currentCommand = 'L';
      else if (currentCommand === 'm') currentCommand = 'l';
    } else {
      cursor += 1;
      continue;
    }
    const kind = currentCommand.toUpperCase();
    const relative = currentCommand !== kind;
    if (kind === 'Z') {
      commands.push(['Z']);
      pointX = subpathX;
      pointY = subpathY;
      previousKind = 'Z';
      continue;
    }
    const values = [];
    for (let index = 0; index < (argumentCounts[kind] || 0); index += 1) {
      values.push(takeNumber());
    }

    if (kind === 'M' || kind === 'L') {
      [pointX, pointY] = place(relative, pointX, pointY, values[0], values[1]);
      if (kind === 'M') {
        subpathX = pointX;
        subpathY = pointY;
      }
      commands.push([kind, pointX, pointY]);
    } else if (kind === 'H') {
      pointX = relative ? pointX + values[0] : values[0];
      commands.push(['L', pointX, pointY]);
    } else if (kind === 'V') {
      pointY = relative ? pointY + values[0] : values[0];
      commands.push(['L', pointX, pointY]);
    } else if (kind === 'C' || kind === 'S') {
      let firstX;
      let firstY;
      let secondX;
      let secondY;
      let endX;
      let endY;
      if (kind === 'C') {
        [firstX, firstY] = place(relative, pointX, pointY, values[0], values[1]);
        [secondX, secondY] = place(relative, pointX, pointY, values[2], values[3]);
        [endX, endY] = place(relative, pointX, pointY, values[4], values[5]);
      } else {
        const reflected = previousKind === 'C' || previousKind === 'S';
        firstX = reflected ? 2 * pointX - controlX : pointX;
        firstY = reflected ? 2 * pointY - controlY : pointY;
        [secondX, secondY] = place(relative, pointX, pointY, values[0], values[1]);
        [endX, endY] = place(relative, pointX, pointY, values[2], values[3]);
      }
      commands.push(['C', firstX, firstY, secondX, secondY, endX, endY]);
      controlX = secondX;
      controlY = secondY;
      pointX = endX;
      pointY = endY;
    } else if (kind === 'Q' || kind === 'T') {
      let quadX;
      let quadY;
      let endX;
      let endY;
      if (kind === 'Q') {
        [quadX, quadY] = place(relative, pointX, pointY, values[0], values[1]);
        [endX, endY] = place(relative, pointX, pointY, values[2], values[3]);
      } else {
        const reflected = previousKind === 'Q' || previousKind === 'T';
        quadX = reflected ? 2 * pointX - controlX : pointX;
        quadY = reflected ? 2 * pointY - controlY : pointY;
        [endX, endY] = place(relative, pointX, pointY, values[0], values[1]);
      }
      quadraticAsCubic(quadX, quadY, endX, endY);
    } else if (kind === 'A') {
      [pointX, pointY] = place(relative, pointX, pointY, values[5], values[6]);
      commands.push(['L', pointX, pointY]);
    }

    previousKind = kind;
    if (kind !== 'C' && kind !== 'S' && kind !== 'Q' && kind !== 'T') {
      controlX = pointX;
      controlY = pointY;
    }
  }
  return commands;
}

function pathBounds(commands) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let pointX = 0;
  let pointY = 0;
  const widen = (x, y) => {
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  };
  for (const command of commands) {
    if (command[0] === 'M' || command[0] === 'L') {
      widen(command[1], command[2]);
      pointX = command[1];
      pointY = command[2];
    } else if (command[0] === 'C') {
      for (let sample = 0; sample <= 16; sample += 1) {
        const t = sample / 16;
        const rest = 1 - t;
        const x = rest * rest * rest * pointX
          + 3 * rest * rest * t * command[1]
          + 3 * rest * t * t * command[3]
          + t * t * t * command[5];
        const y = rest * rest * rest * pointY
          + 3 * rest * rest * t * command[2]
          + 3 * rest * t * t * command[4]
          + t * t * t * command[6];
        widen(x, y);
      }
      pointX = command[5];
      pointY = command[6];
    }
  }
  if (!(left <= right)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, cx: 0, cy: 0, hx: 1, hy: 1, w: 2, h: 2 };
  }
  const width = right - left;
  const height = bottom - top;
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
    h: height
  };
}

function readPathElement(element) {
  const commands = readPathCommands(element.getAttribute('d'));
  return { commands, bounds: pathBounds(commands) };
}

function readStrokeElement(element) {
  const colorElement = directChildren(element, 'color')[0];
  const sizeElement = directChildren(element, 'size')[0];
  return {
    enabled: element.getAttribute('enabled') !== 'false',
    direction: element.getAttribute('direction') || 'centered',
    cap: element.getAttribute('cap') || 'round',
    endSize: parseFloat(element.getAttribute('end-size')) || 1,
    color: readHexColor(colorElement ? colorElement.getAttribute('value') : null),
    size: parseFloat(sizeElement ? sizeElement.getAttribute('value') : '') || 0
  };
}

export {
  pathTokenPattern,
  readPathCommands,
  pathBounds,
  readPathElement,
  readStrokeElement
};
