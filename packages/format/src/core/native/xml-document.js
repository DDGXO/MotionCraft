// Minimal XML reader for MotionCraft definition documents (effect and
// shape definitions). Enough for elements, attributes, text, CDATA,
// comments, and processing instructions. Works in the browser and Node.

function decodeEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function createNode(tagName, attributes) {
  return {
    tagName,
    attributes,
    children: [],
    textParts: [],
    get textContent() {
      return this.textParts.join('')
        + this.children.map((child) => child.textContent).join('');
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name)
        ? this.attributes[name]
        : null;
    },
  };
}

export function parseXmlDocument(xmlText) {
  const text = String(xmlText || '');
  const root = createNode('#document', {});
  const stack = [root];
  let index = 0;
  const top = () => stack[stack.length - 1];

  while (index < text.length) {
    const open = text.indexOf('<', index);
    if (open === -1) {
      top().textParts.push(decodeEntities(text.slice(index)));
      break;
    }
    if (open > index) top().textParts.push(decodeEntities(text.slice(index, open)));

    if (text.startsWith('<!--', open)) {
      const end = text.indexOf('-->', open + 4);
      index = end === -1 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', open)) {
      const end = text.indexOf(']]>', open + 9);
      top().textParts.push(text.slice(open + 9, end === -1 ? text.length : end));
      index = end === -1 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith('<?', open) || text.startsWith('<!', open)) {
      const end = text.indexOf('>', open + 2);
      index = end === -1 ? text.length : end + 1;
      continue;
    }
    if (text.startsWith('</', open)) {
      const end = text.indexOf('>', open + 2);
      if (end === -1) break;
      const tagName = text.slice(open + 2, end).trim();
      for (let depth = stack.length - 1; depth > 0; depth -= 1) {
        if (stack[depth].tagName === tagName) {
          stack.length = depth;
          break;
        }
      }
      index = end + 1;
      continue;
    }

    const end = text.indexOf('>', open + 1);
    if (end === -1) break;
    let inner = text.slice(open + 1, end);
    const selfClosing = /\/\s*$/.test(inner);
    if (selfClosing) inner = inner.replace(/\/\s*$/, '');
    const nameMatch = inner.match(/^\s*([^\s/>]+)/);
    if (!nameMatch) {
      index = end + 1;
      continue;
    }
    const attributes = {};
    const attributePattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let attributeMatch;
    while ((attributeMatch = attributePattern.exec(inner)) !== null) {
      attributes[attributeMatch[1]] = decodeEntities(
        attributeMatch[2] !== undefined ? attributeMatch[2] : attributeMatch[3],
      );
    }
    const node = createNode(nameMatch[1], attributes);
    top().children.push(node);
    if (!selfClosing) stack.push(node);
    index = end + 1;
  }
  return root;
}

export function findFirstElement(node, tagName) {
  if (!node) return null;
  if (node.tagName === tagName) return node;
  for (const child of node.children || []) {
    const found = findFirst(child, tagName);
    if (found) return found;
  }
  return null;
}

