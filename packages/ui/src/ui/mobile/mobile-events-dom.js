export const byId = (id) => document.getElementById(id);

export function on(id, type, handler) {
  const element = byId(id);
  if (element) element.addEventListener(type, handler);
  return element;
}

export function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function iconImage(file, alt) {
  const image = document.createElement('img');
  image.src = `./icons/${file}`;
  image.alt = alt;
  return image;
}
