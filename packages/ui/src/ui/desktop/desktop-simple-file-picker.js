export function pickFiles(accept, multiple, onPicked) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = Boolean(multiple);
  input.onchange = () => {
    const files = [...input.files];
    if (files.length) onPicked(files);
  };
  input.click();
}
