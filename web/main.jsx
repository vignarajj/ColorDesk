import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Shuffle,
  ImagePlus,
  Bookmark,
  Share2,
  Download,
  Copy,
  Plus,
  X,
  Lock,
  LockOpen,
  SlidersHorizontal,
  Sun,
  Moon,
  Undo2,
  Redo2,
  Code2,
  Contrast,
  Blend,
  FolderHeart,
  Palette,
  Pipette,
  ArrowUpRight,
  Trash2,
  ArrowRight,
  Upload,
  Monitor,
  Smartphone,
} from "lucide-react";
import {
  hexToRgb,
  rgbToHsl,
  contrastRatio,
  fixContrastOklch,
  readableTextOn,
} from "../src/lib/contrast";
import { hexToOklch } from "../src/lib/oklch";
import { scheme, dominant, theme, output, decode, valid, rgb } from "./engine";
import "./style.css";
const presets = [
  "FFDB99 FF986E EF6262 804D79 322D52",
  "CDEBF1 7DD3C8 10968C 10526A 132F44",
  "FFE0F1 F6A4CD BC7AE9 7554DE 311B68",
  "E6EDBB C2D878 679E67 256755 163839",
  "FCE6BB E6AD6B B96644 76413B 392C30",
];
const make = (colors) =>
  colors.map((hex, i) => ({ hex, name: "Color " + (i + 1) }));
const preset = (i) => make(presets[i].split(" ").map((x) => "#" + x));
const good = (t) =>
  Array.isArray(t) &&
  t.length >= 2 &&
  t.length <= 12 &&
  t.every(
    (x) => valid(x?.hex) && typeof x.name === "string" && x.name.length <= 64,
  );
function initial() {
  try {
    const hash = location.hash.slice(1);
    if (hash) {
      const t = JSON.parse(decodeURIComponent(hash));
      if (good(t)) return t.map(({ hex, name }) => ({ hex, name }));
    }
    const t = JSON.parse(localStorage.getItem("cd-current"));
    if (good(t)) return t;
  } catch {}
  return preset(0);
}
function library() {
  try {
    return JSON.parse(localStorage.getItem("cd-saved") || "[]").filter(
      (s) => typeof s?.title === "string" && good(s.tokens),
    );
  } catch {
    return [];
  }
}
function download(url, name) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
function file(content, name) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function sheet(tokens) {
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 100 + tokens.length * 92;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1000, canvas.height);
  ctx.fillStyle = "black";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText("ColorDesk", 35, 60);
  tokens.forEach(({ name, hex }, i) => {
    const y = 100 + i * 92;
    ctx.fillStyle = hex;
    ctx.fillRect(0, y, 1000, 92);
    ctx.fillStyle = readableTextOn(hex);
    ctx.font = "24px monospace";
    ctx.fillText(name, 35, y + 55, 690);
    ctx.fillText(hex, 825, y + 55);
  });
  download(canvas.toDataURL(), "ColorDesk.png");
}
function Landscape({ colors }) {
  const [a, b, c, d, e] = Array.from(
    { length: 5 },
    (_, i) => colors[Math.round((i * (colors.length - 1)) / 4)],
  );
  return (
    <svg
      className="land"
      viewBox="0 0 600 210"
      preserveAspectRatio="xMidYMid slice"
      aria-label="Landscape rendered in your colors"
      role="img"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor={c} />
          <stop offset=".7" stopColor={a} />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0H600V210H0Z" />
      <circle cx="373" cy="89" r="47" fill={a} />
      <circle cx="373" cy="89" r="39" fill="white" opacity=".45" />
      <path
        fill={b}
        d="M0 102L80 65 107 79 137 72 220 106 272 82 300 91 349 118 430 88 455 94 529 60 600 91V210H0Z"
      />
      <path
        fill={c}
        d="M0 66L70 82 118 105 175 92 214 113 260 120 290 130 377 143 443 114 492 105 600 69V210H0Z"
      />
      <path
        fill={d}
        d="M0 90Q74 98 131 131T296 167L340 165 419 145 475 122 540 116 600 88V210H0Z"
      />
      <path
        fill={e}
        d="M0 125Q76 136 132 163T305 190Q402 181 470 153T600 131V210H0Z"
      />
      {Array.from({ length: 95 }, (_, i) => {
        const x = i * 6.5,
          h =
            6 +
            Math.abs(Math.sin(i * 91)) *
              34 *
              Math.pow(Math.abs(x - 300) / 300, 1.7);
        return (
          <path
            key={i}
            transform={
              "translate(" +
              x +
              " " +
              (198 - Math.abs(300 - x) * 0.2) +
              ") scale(" +
              h / 20 +
              ")"
            }
            fill={e}
            d="M0 -20L-4 -9H-2L-6 0H-3L-8 9H8L3 0H6L2 -9H4Z"
          />
        );
      })}
      <path
        stroke={e}
        fill="none"
        strokeWidth="2"
        d="M198 54q7 -2 11 4q1 -6 9 -8m18 -14q5 -1 8 3q1 -4 7 -5m-24 33q4 -1 7 2q1 -4 6 -5"
      />
    </svg>
  );
}
function App() {
  const [tokens, set] = useState(initial),
    [past, P] = useState([]),
    [next, N] = useState([]),
    [dialog, D] = useState(""),
    [idx, I] = useState(0),
    [dark, B] = useState(false),
    [tab, T] = useState("Code"),
    [format, F] = useState("css"),
    [source, S] = useState("Palette"),
    [saved, L] = useState(library),
    [notice, A] = useState(""),
    [input, U] = useState(""),
    [title, H] = useState(""),
    [mode, M] = useState("Analogous"),
    [angle, G] = useState(110),
    [kind, K] = useState("linear"),
    [fg, Q] = useState(4),
    [bg, R] = useState(0),
    [mobile, V] = useState(false),
    [photo, W] = useState(null),
    [sample, J] = useState([]),
    [preview, Y] = useState(false);
  const [view, View] = useState("Card");
  const timer = useRef(),
    modal = useRef(),
    seq = useRef(0),
    image = useRef();
  const colors = tokens.map((t) => t.hex),
    current = colors[idx] || colors[0],
    ui = theme(colors, dark);
  const display =
    dialog === "Edit color" && /^#?[0-9a-f]{6}$/i.test(input)
      ? "#" + input.replace("#", "")
      : current;
  const hex = hexToRgb(display),
    [h, s, l] = rgbToHsl(...hex),
    ok = hexToOklch(display);
  const pair = [
      Math.min(fg, colors.length - 1),
      Math.min(bg, colors.length - 1),
    ],
    ratio = contrastRatio(...pair.map((i) => colors[i]));
  const gradient =
    kind +
    "-gradient(" +
    (kind === "linear"
      ? angle + "deg, "
      : kind === "conic"
        ? "from " + angle + "deg, "
        : "circle, ") +
    colors.join(", ") +
    ")";
  const selected =
    source === "Palette"
      ? tokens
      : Object.entries(theme(colors, source === "Dark theme")).map(
          ([name, hex]) => ({ name, hex }),
        );
  const code = output(selected, format, source);
  function say(msg) {
    clearTimeout(timer.current);
    A(msg);
    timer.current = setTimeout(() => A(""), 3200);
  }
  function change(t) {
    if (!good(t))
      return say("Choose 2–12 colors with names up to 64 characters.");
    P((p) => [...p.slice(-39), tokens]);
    N([]);
    set(t);
    Y(false);
  }
  function patch(i, obj) {
    change(tokens.map((t, j) => (i === j ? { ...t, ...obj } : t)));
  }
  function store(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      say("Storage unavailable. Download a backup.");
      return false;
    }
  }
  useEffect(() => {
    store("cd-current", tokens);
  }, [tokens]);
  useEffect(() => {
    if (dialog) {
      modal.current.showModal();
    } else modal.current.close();
  }, [dialog]);
  useEffect(() => {
    if (location.hash)
      history.replaceState(null, "", location.pathname + location.search);
    const paste = (e) => {
      const f = e.clipboardData?.files[0];
      if (f?.type.startsWith("image/")) {
        e.preventDefault();
        load(f);
      }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);
  async function copy(x, msg = "Copied") {
    try {
      await navigator.clipboard.writeText(x);
      say(msg);
    } catch {
      window.prompt("Copy this value", x);
    }
  }
  function shuffle() {
    if (tokens.every((t) => t.lock)) return say("Unlock a color first.");
    const n = ++seq.current,
      sw =
        n < presets.length && tokens.length === 5
          ? preset(n).map((t) => t.hex)
          : scheme(
              rgb([
                Math.random() * 255,
                Math.random() * 255,
                Math.random() * 255,
              ]),
              "Analogous",
              tokens.length,
            );
    change(tokens.map((t, i) => (t.lock ? t : { ...t, hex: sw[i] })));
  }
  async function load(f) {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|avif)$/.test(f.type) || f.size > 16e6)
      return say("Choose PNG, JPEG, WebP or AVIF under 16 MB.");
    try {
      const bitmap = await createImageBitmap(f),
        canvas = document.createElement("canvas"),
        scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const list = dominant(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      );
      if (!list.length) return say("No visible colors found.");
      image.current = ctx;
      W(canvas.toDataURL());
      J(list);
      D("Extract from image");
    } catch {
      say("Could not read this image.");
    }
  }
  function editor(i) {
    I(i);
    U(colors[i]);
    H(tokens[i].name);
    D("Edit color");
  }
  function save() {
    const list = [
      { title: title.trim() || "Palette " + (saved.length + 1), tokens },
      ...saved,
    ];
    if (store("cd-saved", list)) {
      L(list);
      D("");
      say("Saved on this device");
    }
  }
  function imp(text) {
    try {
      const t = decode(text);
      if (!good(t)) return say("Import 2–12 colors with short names.");
      change(t);
      D("");
    } catch (e) {
      say(e instanceof SyntaxError ? "Invalid JSON" : e.message);
    }
  }
  const validInput = /^#?[0-9a-f]{6}$/i.test(input);
  const styles = {
    background: ui.surface,
    color: ui.onSurface,
    "--primary": ui.primary,
    "--ink": ui.onPrimary,
  };
  return (
    <>
      <header>
        <div className="wrap row">
          <a href="./" className="brand">
            <img src="./mark.svg" alt="" />
            ColorDesk
          </a>
          <div className="row">
            <button onClick={() => D("Saved palettes")}>
              <FolderHeart />
              Saved {saved.length || ""}
            </button>
            <a href="./mac.html">
              Mac app <ArrowUpRight />
            </a>
          </div>
        </div>
      </header>
      <main
        className="wrap"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          load(e.dataTransfer.files[0]);
        }}
      >
        <div className="title row">
          <h1>Palette studio</h1>
          <div className="row actions">
            <button
              title="Undo"
              disabled={!past.length}
              onClick={() => {
                N([tokens, ...next]);
                set(past.at(-1));
                P(past.slice(0, -1));
              }}
            >
              <Undo2 />
            </button>
            <button
              title="Redo"
              disabled={!next.length}
              onClick={() => {
                P([...past, tokens]);
                set(next[0]);
                N(next.slice(1));
              }}
            >
              <Redo2 />
            </button>
            <i />
            <button
              onClick={() => {
                U("");
                D("Import colors");
              }}
            >
              <Upload />
              Import
            </button>
            <button className="outline" onClick={() => D("Extract from image")}>
              <ImagePlus />
              From image
            </button>
            <button className="solid" onClick={shuffle}>
              <Shuffle />
              Shuffle
            </button>
          </div>
        </div>
        <section className="rack" aria-label="Palette">
          {tokens.map(({ hex, name, lock }, i) => (
            <div
              className="chip"
              key={i}
              style={{ background: hex, color: readableTextOn(hex) }}
            >
              <div className="row controls">
                <button
                  title={(lock ? "Unlock " : "Lock ") + name + " on shuffle"}
                  onClick={() => patch(i, { lock: !lock })}
                >
                  {lock ? <Lock /> : <LockOpen />}
                </button>
                <button title={"Edit " + name} onClick={() => editor(i)}>
                  <SlidersHorizontal />
                </button>
              </div>
              <button
                className="paint"
                aria-label={"Choose " + hex}
                onClick={() => editor(i)}
              ></button>
              <button
                className="value"
                title="Copy hex"
                onClick={() => copy(hex, hex + " copied")}
              >
                {hex}
                <Copy />
              </button>
              <span>{name}</span>
            </div>
          ))}
        </section>
        <div className="row tools">
          <div className="row">
            <button
              disabled={tokens.length >= 12}
              onClick={() =>
                change([
                  ...tokens,
                  {
                    name: "Color " + (tokens.length + 1),
                    hex: scheme(colors.at(-1), "Analogous", 3)[2],
                  },
                ])
              }
            >
              <Plus />
              Add color
            </button>
            <button
              onClick={() => {
                I(0);
                D("Color harmonies");
              }}
            >
              <Palette />
              Harmony
            </button>
          </div>
          <div className="row">
            <button
              onClick={() => {
                H("");
                D("Save palette");
              }}
            >
              <Bookmark />
              Save
            </button>
            <button
              onClick={() =>
                copy(
                  location.href.split("#")[0] +
                    "#" +
                    encodeURIComponent(
                      JSON.stringify(
                        tokens.map(({ hex, name }) => ({ hex, name })),
                      ),
                    ),
                  "Palette link copied",
                )
              }
            >
              <Share2 />
              Share
            </button>
            <button onClick={() => D("Export palette")}>
              <Download />
              Export
            </button>
          </div>
        </div>
        <div className="grid">
          <section className="box">
            <div className="row bar">
              <h2>Live preview</h2>
              <select
                aria-label="Preview layout"
                value={view}
                onChange={(e) => View(e.target.value)}
              >
                <option>Card</option>
                <option>Form</option>
                <option>Dashboard</option>
              </select>
              <div className="row">
                <button
                  title="Toggle mobile preview"
                  aria-pressed={mobile}
                  onClick={() => V(!mobile)}
                >
                  {mobile ? <Monitor /> : <Smartphone />}
                </button>
                <div className="switch">
                  <button
                    title="Light theme"
                    aria-pressed={!dark}
                    onClick={() => B(false)}
                  >
                    <Sun />
                  </button>
                  <button
                    title="Dark theme"
                    aria-pressed={dark}
                    onClick={() => B(true)}
                  >
                    <Moon />
                  </button>
                </div>
              </div>
            </div>
            <article style={styles} className={mobile ? "mobile" : ""}>
              {view === "Form" ? (
                <form
                  className="demo"
                  onSubmit={(e) => {
                    e.preventDefault();
                    say("Preview only · No data sent");
                  }}
                >
                  <h3>Field notes</h3>
                  <p>A monthly letter from the mountains.</p>
                  <label>
                    Email address
                    <input
                      type="email"
                      placeholder="you@example.com"
                      required
                    />
                  </label>
                  <button>Subscribe</button>
                </form>
              ) : view === "Dashboard" ? (
                <div className="demo">
                  <small>ACTIVITY / THIS WEEK</small>
                  <h3>42.6 km</h3>
                  <div className="chart">
                    {[45, 70, 54, 80, 45, 95, 65].map((n, i) => (
                      <div key={i}>
                        <div
                          style={{
                            height: n,
                            background: colors[i % colors.length],
                          }}
                        />
                        {["M", "T", "W", "T", "F", "S", "S"][i]}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <Landscape colors={colors} />
                  <div className="story">
                    <div>
                      <small>FIELD NOTES &nbsp; / &nbsp; 01</small>
                      <h3>Alpine evenings</h3>
                      {preview && (
                        <p>
                          As the sun slips behind the ridge, the last light
                          settles over the valley.
                        </p>
                      )}
                    </div>
                    <button onClick={() => Y(!preview)}>
                      {preview ? "Close" : "Explore"} <ArrowRight />
                    </button>
                  </div>
                </>
              )}
            </article>
          </section>
          <section className="box">
            <div className="bar tabs">
              {[
                ["Code", Code2],
                ["Contrast", Contrast],
                ["Gradient", Blend],
              ].map(([name, Icon]) => (
                <button
                  key={name}
                  aria-pressed={tab === name}
                  onClick={() => T(name)}
                >
                  <Icon />
                  {name}
                </button>
              ))}
            </div>
            {tab === "Code" ? (
              <>
                <div className="row formats">
                  <select
                    aria-label="Format"
                    value={format}
                    onChange={(e) => F(e.target.value)}
                  >
                    {Object.entries({
                      css: "CSS variables",
                      "tailwind-v4": "Tailwind v4",
                      Figma: "Figma JSON",
                      flutter: "Flutter",
                      swiftui: "SwiftUI",
                      Compose: "Compose",
                    }).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Source"
                    value={source}
                    onChange={(e) => S(e.target.value)}
                  >
                    {["Palette", "Light theme", "Dark theme"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div className="code">
                  <pre>
                    {code.split("\n").map((line, i) => (
                      <div key={i}>
                        {line.split(/(#[0-9a-f]{6})/i).map((s, j) =>
                          valid(s) ? (
                            <span key={j}>
                              <b style={{ background: s }} />
                              {s}
                            </span>
                          ) : (
                            s
                          ),
                        )}
                        {"\n"}
                      </div>
                    ))}
                  </pre>
                  <button
                    title="Copy code"
                    onClick={() => copy(code, "Code copied")}
                  >
                    <Copy />
                  </button>
                </div>
              </>
            ) : tab === "Contrast" ? (
              <>
                <div className="row formats">
                  {["Text", "Background"].map((label, j) => (
                    <label key={label}>
                      {label}{" "}
                      <select
                        value={pair[j]}
                        onChange={(e) => (j ? R : Q)(+e.target.value)}
                      >
                        {colors.map((v, i) => (
                          <option key={i} value={i}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div
                  className="sample"
                  style={{
                    color: colors[pair[0]],
                    background: colors[pair[1]],
                  }}
                >
                  Aa &nbsp; {ratio.ratio.toFixed(2)}:1
                </div>
                <p>
                  WCAG AA · Normal text {ratio.passes ? "passes" : "fails"} ·
                  Large text {ratio.ratio >= 3 ? "passes" : "fails"}
                </p>
                {!ratio.passes && (
                  <button
                    className="outline"
                    onClick={() => {
                      const hex = fixContrastOklch(
                        colors[pair[0]],
                        colors[pair[1]],
                      );
                      if (pair[0] === pair[1]) {
                        const other = (pair[0] + 1) % tokens.length;
                        const t = [...tokens];
                        t.splice(other, 0, { name: "Contrast", hex });
                        if (tokens.length >= 12)
                          return say("Choose different swatches first.");
                        change(t);
                        Q(other);
                        R(pair[1] + Number(other <= pair[1]));
                      } else patch(pair[0], { hex });
                    }}
                  >
                    Fix text contrast
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="row formats">
                  <select
                    aria-label="Gradient type"
                    value={kind}
                    onChange={(e) => K(e.target.value)}
                  >
                    {["linear", "radial", "conic"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  {kind !== "radial" && (
                    <label>
                      {angle}°{" "}
                      <input
                        aria-label="Angle"
                        type="range"
                        max="360"
                        value={angle}
                        onChange={(e) => G(+e.target.value)}
                      />
                    </label>
                  )}
                </div>
                <div className="sample" style={{ background: gradient }} />
                <button onClick={() => copy("background: " + gradient + ";")}>
                  <Copy />
                  Copy CSS gradient
                </button>
              </>
            )}
          </section>
        </div>
        <footer className="row">
          <span>Images stay on your device</span>
          <a href="https://github.com/vignarajj/ColorDesk">
            GitHub <ArrowUpRight />
          </a>
        </footer>
      </main>
      <dialog ref={modal} onCancel={() => D("")} aria-label={dialog}>
        <div className="row bar">
          <h2>{dialog}</h2>
          <button title="Close" onClick={() => D("")}>
            <X />
          </button>
        </div>
        {dialog === "Edit color" && (
          <>
            <input
              className="picker"
              aria-label="Pick color"
              type="color"
              value={display}
              onChange={(e) => U(e.target.value)}
            />
            <label>
              Name
              <input
                value={title}
                maxLength={64}
                onChange={(e) => H(e.target.value)}
              />
            </label>
            <label>
              Hex
              <input value={input} onChange={(e) => U(e.target.value)} />
            </label>
            {window.EyeDropper && (
              <button
                onClick={async () => {
                  try {
                    const { sRGBHex } = await new window.EyeDropper().open();
                    U(sRGBHex);
                  } catch {}
                }}
              >
                <Pipette />
                Pick from screen
              </button>
            )}
            {[
              "rgb(" + hex.join(" ") + ")",
              "hsl(" +
                Math.round(h) +
                " " +
                Math.round(s * 100) +
                "% " +
                Math.round(l * 100) +
                "%)",
              "oklch(" +
                ok.l.toFixed(1) +
                "% " +
                ok.c.toFixed(3) +
                " " +
                ok.h.toFixed(1) +
                ")",
            ].map((x) => (
              <button className="line" key={x} onClick={() => copy(x)}>
                {x}
                <Copy />
              </button>
            ))}
            <div className="row">
              <button
                disabled={tokens.length <= 2}
                onClick={() => {
                  change(tokens.filter((_, i) => i !== idx));
                  D("");
                }}
              >
                <Trash2 />
                Remove
              </button>
              <button
                className="solid"
                disabled={!validInput}
                onClick={() => {
                  patch(idx, {
                    name: title.trim() || "Color " + (idx + 1),
                    hex: "#" + input.replace("#", "").toUpperCase(),
                  });
                  D("");
                }}
              >
                Apply
              </button>
            </div>
          </>
        )}
        {dialog === "Save palette" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              placeholder="Palette name"
              aria-label="Palette name"
              maxLength={60}
              value={title}
              onChange={(e) => H(e.target.value)}
            />
            <button className="solid">Save on device</button>
          </form>
        )}
        {dialog === "Saved palettes" && (
          <>
            {!saved.length && (
              <p>
                Use Save to keep a palette in this browser. Clearing site data
                removes saved palettes.
              </p>
            )}
            {saved.map(({ title, tokens }, i) => (
              <div className="row" key={i}>
                <button
                  onClick={() => {
                    change(tokens);
                    D("");
                  }}
                >
                  <span className="strip">
                    {tokens.map((t, j) => (
                      <b key={j} style={{ background: t.hex }} />
                    ))}
                  </span>
                  {title}
                </button>
                <button
                  title="Delete"
                  onClick={() => {
                    if (confirm("Delete this palette?")) {
                      const list = saved.filter((_, j) => i !== j);
                      if (store("cd-saved", list)) L(list);
                    }
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </>
        )}
        {dialog === "Color harmonies" && (
          <>
            <select
              aria-label="Base color"
              value={idx}
              onChange={(e) => I(+e.target.value)}
            >
              {colors.map((x, i) => (
                <option key={i} value={i}>
                  {x}
                </option>
              ))}
            </select>
            {["Analogous", "Shades", "Triadic", "Complementary"].map((x) => (
              <button
                className="line"
                key={x}
                aria-pressed={x === mode}
                onClick={() => M(x)}
              >
                {x}
                <span className="strip">
                  {scheme(current, x, tokens.length).map((v, i) => (
                    <b key={i} style={{ background: v }} />
                  ))}
                </span>
              </button>
            ))}
            <button
              className="solid"
              onClick={() => {
                change(make(scheme(current, mode, tokens.length)));
                D("");
              }}
            >
              Use harmony
            </button>
          </>
        )}
        {dialog === "Extract from image" && (
          <>
            <p>
              Drop a screenshot on the studio, paste it or choose a local file.
              Up to 16 MB.
            </p>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              onChange={(e) => load(e.target.files[0])}
            />
            {photo && (
              <>
                <img
                  className="photo"
                  src={photo}
                  alt="Click a pixel to add it"
                  onClick={(e) => {
                    const r = e.target.getBoundingClientRect(),
                      ctx = image.current;
                    const data = ctx.getImageData(
                      ((e.clientX - r.left) * ctx.canvas.width) / r.width,
                      ((e.clientY - r.top) * ctx.canvas.height) / r.height,
                      1,
                      1,
                    ).data;
                    if (data[3] && sample.length < 12) {
                      const color = rgb(data.slice(0, 3));
                      if (sample.includes(color))
                        say("Already sampled " + color);
                      else J([...sample, color]);
                    }
                  }}
                />
                <p>
                  Click the image to sample a pixel. Tap a color to remove it.
                </p>
                <div className="samples">
                  {sample.map((x, i) => (
                    <button
                      key={i}
                      title={x}
                      style={{ background: x, color: readableTextOn(x) }}
                      onClick={() => J(sample.filter((_, j) => j !== i))}
                    >
                      <X />
                    </button>
                  ))}
                </div>
                <button
                  className="solid"
                  disabled={sample.length < 2}
                  onClick={() => {
                    change(make(sample));
                    D("");
                    W(null);
                    image.current = null;
                  }}
                >
                  Use {sample.length} colors
                </button>
              </>
            )}
          </>
        )}
        {dialog === "Import colors" && (
          <>
            <p>
              Paste CSS variables, hex colors or Figma DTCG JSON. Use 2–12
              opaque sRGB colors without aliases.
            </p>
            <input
              type="file"
              accept=".json,.txt,.css"
              onChange={async (e) => {
                const f = e.target.files[0];
                if (f && f.size <= 250000) U(await f.text());
                else say("Select a file under 250 KB.");
              }}
            />
            <textarea
              aria-label="Color input"
              placeholder="#FFECC2 #183750"
              maxLength={250000}
              value={input}
              onChange={(e) => U(e.target.value)}
            />
            <button className="solid" onClick={() => imp(input)}>
              Import palette
            </button>
          </>
        )}
        {dialog === "Export palette" && (
          <>
            <p>
              Download the current palette or a theme as DTCG JSON for Figma
              Variables.
            </p>
            {["Palette", "Light theme", "Dark theme"].map((x) => (
              <button
                className="line"
                key={x}
                onClick={() =>
                  file(
                    output(
                      x === "Palette"
                        ? tokens
                        : Object.entries(theme(colors, x === "Dark theme")).map(
                            ([name, hex]) => ({ name, hex }),
                          ),
                      "Figma",
                    ),
                    "ColorDesk-" + x + ".json",
                  )
                }
              >
                {x} · Figma JSON
                <Download />
              </button>
            ))}
            <button className="line" onClick={() => sheet(tokens)}>
              Palette sheet · PNG
              <Download />
            </button>
            <button
              className="line"
              onClick={() =>
                file(
                  code,
                  "ColorDesk." +
                    ({
                      Figma: "json",
                      flutter: "dart",
                      swiftui: "swift",
                      Compose: "kt",
                    }[format] || "css"),
                )
              }
            >
              Current code · {format} / {source}
              <Download />
            </button>
          </>
        )}
        {notice && <p role="status">{notice}</p>}
      </dialog>
      {!dialog && notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js")
    .catch(() => console.warn("Offline cache unavailable"));
