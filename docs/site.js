const tools = [
  ["Sandbox","M3 4h18v16H3z M3 9h18 M10 9v11","sandbox-dark.png","Dark theme with buttons and status labels","Preview both themes",
   "Compare buttons, status labels and charts on light and dark backgrounds before committing to a palette.",
   ["Share primary, secondary and accent colors across themes.","Tune each background, card and text color independently.","Save the theme or copy its CSS."]],
  ["Color Picker","M14 6l4-4 4 4-4 4M11 5l8 8M13 7L3 17v4h4L17 11","picker.jpg","Color wheel and gradient stops","Pick a pixel anywhere",
   "Choose Pick Loupe and click a pixel on your screen. ColorDesk saves it to Swatches automatically.",
   ["Copy HEX, OKLCH or a Tailwind token.","Drag gradient stops and change the angle.","Save a gradient to reuse later."]],
  ["Swatches","M2 8l10-5 10 5-10 5z M2 12l10 5 10-5 M2 16l10 5 10-5","swatches-export.jpg","Swatch history and export formats","Take colors into code",
   "Search your history by color name, HEX value or source app. Copy just the matching colors across all pages.",
   ["Export CSS variables or Tailwind v4 tokens.","Generate SwiftUI, Flutter or W3C JSON.","Save a PNG preview of the first five matches."]],
  ["Contrast","M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20 M12 2v20 M16 5v14 M19 7v10","contrast-check.png","Text on a card passes at 17.85 to 1","Check text contrast",
   "The Sandbox measures text against the card behind it. This check covers that single pair.",
   ["Check the 4.5:1 threshold for normal text.","Try Fix Contrast if the pair fails.","Switch themes to check the other background."]],
  ["AI Extract","M10 3l2.5 7L20 13l-7.5 2.5L10 23l-2.5-7.5L1 13l6.5-3z M19 1v6 M16 4h6","ai-extract.jpg","Pasted CSS mapped to four color roles","Start with existing CSS",
   "Paste a stylesheet, extract the palette and see which colors are used for surfaces, cards and accents.",
   ["Review the source badge and rationale.","Send colors to the Sandbox or Swatches.","Optionally connect Ollama for model-assisted extraction."]]
];
const choices = document.querySelector("#choices");
const screenImage = document.querySelector("#screen");
for (const [name,path,file,alt,title,description,steps] of tools) {
  const button = document.createElement("button");
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+name;
  button.setAttribute("aria-pressed", "false");
  button.onclick = () => {
    for (const choice of choices.children) choice.setAttribute("aria-pressed", String(choice === button));
    screenImage.src = "images/" + file;
    screenImage.alt = alt;
    document.querySelector(".demo h3").textContent = title;
    document.querySelector(".demo p").textContent = description;
    document.querySelectorAll(".demo li").forEach((item,i) => item.textContent = steps[i]);
  };
  choices.append(button);
}
choices.firstElementChild.click();

const statusMessage = document.querySelector("output");
let timeout;
async function copy(value, message, fallback) {
  try {
    await navigator.clipboard.writeText(value);
    statusMessage.textContent = message;
  } catch {
    statusMessage.textContent = fallback;
  }
  clearTimeout(timeout);
  timeout = setTimeout(() => statusMessage.textContent = "", 3000);
}
for (const swatch of document.querySelectorAll(".palette button")) {
  const hex = swatch.textContent;
  swatch.setAttribute("aria-label", "Copy " + hex);
  swatch.onclick = () => copy(hex, hex + " copied", "Copy manually — " + hex);
}
document.querySelector("#copy").onclick = () => copy(document.querySelector("pre code").textContent,
  "Homebrew commands copied", "Select and copy the commands in the Terminal block.");
