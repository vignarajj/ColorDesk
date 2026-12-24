import React, { useState } from "react";
import { Copy, Plus, ArrowLeftRight } from "lucide-react";
import { colorName, gradientCSS, mix } from "./mixing";

export default function Mixer({ tokens, copy, add }) {
  const [all, setAll] = useState(false);
  const [indices, setIndices] = useState([0, null]);
  const [weight, setWeight] = useState(50);
  const [space, setSpace] = useState("srgb");
  const [angle, setAngle] = useState(110);
  const [kind, setKind] = useState("linear");
  const ends = indices.map((i) =>
    Math.min(i ?? tokens.length - 1, tokens.length - 1),
  );
  const [a, b] = ends.map((i) => tokens[i]);
  const middle = mix(a.hex, b.hex, weight, space);
  const stops = all ? tokens.map((t) => t.hex) : [a.hex, middle, b.hex];
  const gradient = gradientCSS(kind, angle, stops);
  const name = all
    ? tokens[0].name + " → " + tokens.at(-1).name
    : a.name + " → " + b.name;
  const already = tokens.some(
    (t) => t.hex.toUpperCase() === middle.toUpperCase(),
  );
  return (
    <div className="mixer">
      <div className="row">
        <div className="switch">
          {["Two colors", "Full palette"].map((label, i) => (
            <button
              key={label}
              aria-pressed={all === !!i}
              onClick={() => setAll(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Gradient type"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {["linear", "radial", "conic"].map((x) => (
            <option key={x} value={x}>
              {x[0].toUpperCase() + x.slice(1)}
            </option>
          ))}
        </select>
      </div>
      {!all && (
        <div className="ends">
          {ends.map((value, j) => (
            <React.Fragment key={j}>
              {j === 1 && (
                <button
                  title="Swap colors"
                  onClick={() => setIndices([...ends].reverse())}
                >
                  <ArrowLeftRight />
                </button>
              )}
              <label>
                <i style={{ background: tokens[value].hex }} />
                <select
                  aria-label={j ? "End color" : "Start color"}
                  value={value}
                  onChange={(e) =>
                    setIndices(
                      ends.map((v, i) => (i === j ? +e.target.value : v)),
                    )
                  }
                >
                  {tokens.map((t, i) => (
                    <option key={i} value={i}>
                      {t.name} · {t.hex}
                    </option>
                  ))}
                </select>
              </label>
            </React.Fragment>
          ))}
        </div>
      )}
      <div
        className="gradient-preview"
        style={{ background: gradient }}
        role="img"
        aria-label={name}
      />
      <div className="row">
        <strong>{name}</strong>
        <button
          title="Copy CSS gradient"
          onClick={() =>
            copy("background: " + gradient + ";", "CSS gradient copied")
          }
        >
          <Copy />
          Copy CSS
        </button>
      </div>
      {kind !== "radial" && (
        <label className="slide">
          Angle
          <input
            aria-label="Angle"
            type="range"
            min="0"
            max="360"
            value={angle}
            onChange={(e) => setAngle(+e.target.value)}
          />
          <output>{angle}°</output>
        </label>
      )}
      {!all && (
        <>
          <div className="row">
            <label htmlFor="mixWeight">Center mix</label>
            <select
              aria-label="Mixing space"
              value={space}
              onChange={(e) => setSpace(e.target.value)}
            >
              <option value="srgb">sRGB</option>
              <option value="oklab">OKLab</option>
            </select>
          </div>
          <div className="slide">
            <span>{100 - weight}%</span>
            <input
              id="mixWeight"
              type="range"
              min="0"
              max="100"
              value={weight}
              onChange={(e) => setWeight(+e.target.value)}
              style={{
                background:
                  "linear-gradient(to right in " +
                  space +
                  ", " +
                  a.hex +
                  ", " +
                  b.hex +
                  ")",
              }}
            />
            <span>{weight}%</span>
          </div>
          <div className="row result">
            <button
              title="Copy mixed hex"
              onClick={() => copy(middle, middle + " copied")}
            >
              <i style={{ background: middle }} />
              <span>
                {colorName(middle)}
                <br />
                {middle}
              </span>
              <Copy />
            </button>
            <button
              className="solid"
              disabled={already || tokens.length >= 12}
              onClick={() => {
                setIndices(ends);
                add(middle);
              }}
            >
              {already ? (
                "In palette"
              ) : tokens.length >= 12 ? (
                "Palette full"
              ) : (
                <>
                  <Plus />
                  Add mix
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
