import { afterEach, describe, expect, it } from "vitest";
import { suppressNativeContextMenu } from "./contextMenu";

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.innerHTML = "";
});

/** Sends a right-click to the element and says whether the page cancelled it. */
function rightClick(element: Element): boolean {
  const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  element.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("suppressNativeContextMenu", () => {
  it("cancels the web view's own menu (Reload, Inspect Element) on ordinary content", () => {
    stop = suppressNativeContextMenu(document);
    document.body.innerHTML = `<main><button id="b">Save</button><p id="p">text</p></main>`;
    expect(rightClick(document.getElementById("b")!)).toBe(true);
    expect(rightClick(document.getElementById("p")!)).toBe(true);
    expect(rightClick(document.body)).toBe(true);
  });

  it("keeps the menu on text fields, so Cut, Copy and Paste stay reachable", () => {
    stop = suppressNativeContextMenu(document);
    document.body.innerHTML = `<input id="i" /><textarea id="t"></textarea><div id="c" contenteditable="true">x</div>`;
    expect(rightClick(document.getElementById("i")!)).toBe(false);
    expect(rightClick(document.getElementById("t")!)).toBe(false);
    expect(rightClick(document.getElementById("c")!)).toBe(false);
  });

  it("does not treat sliders and checkboxes as somewhere to paste", () => {
    stop = suppressNativeContextMenu(document);
    document.body.innerHTML = `<input id="r" type="range" /><input id="k" type="checkbox" />`;
    expect(rightClick(document.getElementById("r")!)).toBe(true);
    expect(rightClick(document.getElementById("k")!)).toBe(true);
  });

  it("stops suppressing once the returned function is called", () => {
    stop = suppressNativeContextMenu(document);
    stop();
    stop = undefined;
    document.body.innerHTML = `<p id="p">text</p>`;
    expect(rightClick(document.getElementById("p")!)).toBe(false);
  });
});
