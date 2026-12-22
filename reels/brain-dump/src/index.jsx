import React, {useMemo} from "react";
import {registerRoot, Composition, AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig, delayRender, continueRender, cancelRender} from "remotion";
import {LEFT, RIGHT} from "./tasks";

const PINK = "#cf1f63", INK = "#111413";

/* ---------- fonts ---------- */
const FONTS = [
  ["Poppins", "poppins-latin-500-normal", {weight: "500"}],
  ["Poppins", "poppins-latin-600-normal", {weight: "600"}],
  ["Montserrat", "montserrat-latin-400-normal", {}],
  ["Script", "sacramento-latin-400-normal", {}],
  ["Hand", "patrick-hand-latin-400-normal", {}],
  ["Playfair", "playfair-display-latin-900-normal", {weight: "900"}],
  ["Playfair", "playfair-display-latin-800-italic", {weight: "800", style: "italic"}],
];
const wait = delayRender("fonts");
Promise.all(FONTS.map(([f, file, d]) => new FontFace(f, `url(${staticFile(file + ".woff2")})`, d).load().then((x) => document.fonts.add(x))))
  .then(() => continueRender(wait)).catch(cancelRender);

/* ---------- timing (seconds) ---------- */
const PUSH = [1.45, 2.25]; // camera dives into the page
const PULL = [3.55, 5.0]; // pulls back while the list piles up
const SORT = [5.85, 6.95]; // letters land
const CALM = [7.0, 7.45]; // everything that isn't today fades
const BACK = [7.95, 8.75]; // back to the bed
const SLOW = [2.15, 2.56, 2.98, 3.36]; // pen-written items
const TOTAL = LEFT.length + RIGHT.length;
const startOf = (i) => (i < 4 ? SLOW[i] : 3.72 + 1.88 * Math.pow((i - 3) / (TOTAL - 4), 0.62));
const durOf = (i) => (i < 4 ? 0.34 : 0.16);

const clamp = {extrapolateLeft: "clamp", extrapolateRight: "clamp"};
const soft = Easing.bezier(0.65, 0, 0.35, 1), out = Easing.bezier(0.16, 1, 0.3, 1);
const ramp = (t, [a, b], easing = soft) => interpolate(t, [a, b], [0, 1], {...clamp, easing});
const mix = (a, b, k) => a + (b - a) * k;
const mixQ = (p, q, k) => p.map(([x, y], i) => [mix(x, q[i][0], k), mix(y, q[i][1], k)]);
const jit = (i, n) => (Math.sin(i * 127.1 + n * 311.7) * 43758.5) % 1;

/* ---------- the page as a real tilted plane ---------- */
const W = 1000, H = 1414;
const plane = ([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) => {
  const a = x1 - x2, b = x3 - x2, c = x0 - x1 + x2 - x3, d = y1 - y2, e = y3 - y2, f = y0 - y1 + y2 - y3, D = a * e - b * d;
  const g = (c * e - b * f) / D, k = (a * f - c * d) / D;
  const m = [x1 - x0 + g * x1, x3 - x0 + k * x3, y1 - y0 + g * y1, y3 - y0 + k * y3];
  return {
    css: `matrix3d(${[m[0] / W, m[2] / W, 0, g / W, m[1] / H, m[3] / H, 0, k / H, 0, 0, 1, 0, x0, y0, 0, 1].join(",")})`,
    at: (x, y) => { const u = x / W, v = y / H, w = g * u + k * v + 1; return [(m[0] * u + m[1] * v + x0) / w, (m[2] * u + m[3] * v + y0) / w]; },
  };
};
// corners on screen: top-left, top-right, bottom-right, bottom-left
const LYING = [[90, 1235], [790, 1150], [1130, 2010], [262, 2120]];
const CLOSE = [[-120, 300], [1990, 190], [2120, 3200], [-190, 3330]];
const FULL = [[84, 322], [990, 308], [1022, 1600], [58, 1616]];

const COLX = [92, 92 + 397 + 44], ROW0 = 226, ROWH = 41;
const FONT = "31px Hand", TRACK = 0.93;

const Row = ({i, item, t}) => {
  const [text, letter] = item ? item.split("|") : ["", ""];
  const on = item ? interpolate(t, [startOf(i), startOf(i) + durOf(i)], [0, 1], clamp) : 0;
  const land = SORT[0] + (SORT[1] - SORT[0] - 0.2) * (((i % 28) + (i >= 28 ? 9 : 0)) / 37);
  const stamp = item ? ramp(t, [land, land + 0.2], out) : 0;
  const calm = ramp(t, CALM);
  const today = letter === "T";
  const strike = letter === "X" ? ramp(t, [land + 0.15, land + 0.4], out) : 0;
  return (
    <div style={{height: ROWH, borderBottom: "1.5px solid #b5b0b2", display: "flex", alignItems: "flex-end", justifyContent: "space-between", position: "relative"}}>
      {today && <div style={{position: "absolute", left: -4, right: -6, top: 5, bottom: 2, borderRadius: 7, background: "#cf1f6338", transformOrigin: "0 50%", scale: `${calm} 1`}} />}
      <span style={{position: "relative", font: `${FONT}`, lineHeight: "37px", letterSpacing: TRACK, color: "#16161c", whiteSpace: "nowrap", opacity: today ? 1 : mix(1, 0.3, calm),
        transform: `translate(6px,${jit(i, 2) * 1.5}px) rotate(${jit(i, 3) * 0.5}deg)`, clipPath: `inset(-10px ${100 - on * 100}% -10px -10px)`}}>
        {text}
        {strike > 0 && <i style={{position: "absolute", left: -4, right: -4, top: 20, height: 3, borderRadius: 2, background: PINK, transformOrigin: "0 50%", transform: `rotate(${jit(i, 5) * 1.2}deg) scaleX(${strike})`}} />}
      </span>
      <em style={{position: "relative", width: 27, height: 27, border: "1.7px solid #666", marginBottom: 5, font: "26px/24px Hand", textAlign: "center", color: today ? PINK : "#16161c", opacity: today ? 1 : mix(1, 0.4, calm)}}>
        <b style={{display: "block", fontWeight: 400, opacity: Math.min(1, stamp * 2), scale: String(mix(2.4, 1, stamp))}}>{letter}</b>
      </em>
    </div>
  );
};

const Page = ({t}) => (
  <>
    <div style={{display: "flex", alignItems: "center", gap: 26, height: 90}}>
      <span style={{font: "74px/1 Script", marginTop: -22, color: "#333", WebkitTextStroke: ".8px #333", whiteSpace: "nowrap"}}>Brain dump</span>
      <div style={{flex: 1, borderTop: "2px solid #777"}} />
    </div>
    <div style={{font: "17px/20px Montserrat", letterSpacing: ".06em", color: "#444", display: "flex", gap: 30, margin: "14px 0"}}>
      {["SORT IT LATER:", "T - TODAY", "W - THIS WEEK", "L - LATER", "X - DROP IT"].map((k) => <span key={k}>{k}</span>)}
    </div>
    <div style={{display: "grid", gridTemplateColumns: "397px 397px", columnGap: 44}}>
      {[LEFT, RIGHT].map((list, c) => <div key={c}>{Array.from({length: 28}, (_, r) => <Row key={r} i={c * 28 + r} item={list[r]} t={t} />)}</div>)}
    </div>
  </>
);

/* ---------- photo: top strip stretched so there's headroom for the headline ---------- */
const PH = 1540, OX = -385, DROP = 380, CUT = 190;
const Photo = ({zoom, blur, dim}) => (
  <AbsoluteFill style={{scale: String(zoom), transformOrigin: "60% 60%", filter: `hue-rotate(1deg) saturate(1.2) brightness(${dim})${blur > 0.1 ? ` blur(${blur}px)` : ""}`}}>
    <div style={{position: "absolute", inset: `0 0 auto 0`, height: CUT + DROP + 1, overflow: "hidden"}}>
      <Img src={staticFile("background.jpg")} style={{position: "absolute", left: OX, top: 0, width: PH, height: PH * (CUT + DROP) / CUT, maxWidth: "none"}} />
    </div>
    <div style={{position: "absolute", left: 0, right: 0, top: CUT + DROP, bottom: 0, overflow: "hidden"}}>
      <Img src={staticFile("background.jpg")} style={{position: "absolute", left: OX, top: -CUT, width: PH, height: PH, maxWidth: "none"}} />
    </div>
  </AbsoluteFill>
);

const Pen = ({x, y, angle, size, lift}) => (
  // x,y is the nib
  <svg width="1080" height="1920" style={{position: "absolute", inset: 0, overflow: "visible", filter: `drop-shadow(${12 + lift * 26}px ${14 + lift * 34}px ${9 + lift * 14}px rgba(43,0,17,${0.62 - lift * 0.3}))`}}>
    <defs>
      <linearGradient id="b" x2="0" y2="1"><stop stopColor="#0c0b0d" /><stop offset=".22" stopColor="#77727a" /><stop offset=".36" stopColor="#29262b" /><stop offset="1" stopColor="#050505" /></linearGradient>
      <linearGradient id="g" x2="0" y2="1"><stop stopColor="#8a5a2c" /><stop offset=".28" stopColor="#ffe9c0" /><stop offset=".55" stopColor="#d39b58" /><stop offset="1" stopColor="#6d431d" /></linearGradient>
    </defs>
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${size}) translate(-806 0)`}>
      <path d="M8-23Q-16-20-16 0T8 23L290 32V-32Z" fill="url(#b)" />
      <path d="M290-32 620-29Q690-26 730-15V15Q690 26 620 29L290 32Z" fill="url(#b)" />
      <path d="M730-15 794-4Q806-2 806 0T794 4L730 15Z" fill="url(#g)" />
      <rect x="14" y="-25" width="11" height="50" rx="3" fill="url(#g)" />
      <rect x="276" y="-34" width="24" height="68" rx="4" fill="url(#g)" />
      <rect x="540" y="-31" width="11" height="62" rx="3" fill="url(#g)" />
      <path d="M20-19H200Q222-19 222-11T200-3L20-7Z" fill="url(#g)" />
    </g>
  </svg>
);

const Reel = () => {
  const frame = useCurrentFrame(), {fps} = useVideoConfig(), t = frame / fps;
  const widths = useMemo(() => { const c = document.createElement("canvas").getContext("2d"); c.font = FONT; return LEFT.slice(0, 4).map((s) => { const w = s.split("|")[0]; return c.measureText(w).width + w.length * TRACK; }); }, []);

  /* camera */
  const push = ramp(t, PUSH), pull = ramp(t, PULL), back = ramp(t, BACK);
  let quad = mixQ(LYING, CLOSE, push);
  quad = mixQ(quad, FULL, pull);
  quad = mixQ(quad, LYING, back);
  const up = push * (1 - back); // 0 = on the bed, 1 = held up to the camera
  const drift = Math.sin(t * 0.9) * 5 * up;
  quad = quad.map(([x, y]) => [x + drift, y - drift * 0.6]);
  const pl = plane(quad);

  /* pen */
  const rest = {x: 1010 + 105, y: 1800, a: 71, s: 0.72};
  let tipX = COLX[0] + 6, tipY = ROW0 + 34;
  for (let i = 0; i < 4; i++) {
    const s = startOf(i), k = interpolate(t, [s, s + durOf(i)], [0, 1], clamp);
    if (t >= s) { tipX = COLX[0] + 6 + widths[i] * k; tipY = ROW0 + ROWH * i + 31 + (k < 1 ? Math.sin(t * 75) * 7 : 0); }
    if (i < 3) { const hop = ramp(t, [s + durOf(i), startOf(i + 1)]); if (hop > 0) { tipX = mix(tipX, COLX[0] + 6, hop); tipY = mix(tipY, ROW0 + ROWH * (i + 1) + 31, hop) - Math.sin(hop * Math.PI) * 10; } }
  }
  const [wx, wy] = pl.at(tipX, tipY);
  const grab = ramp(t, [1.5, 2.12]), leave = ramp(t, [3.7, 4.35], Easing.in(Easing.cubic)), home = ramp(t, [8.0, 8.75], out);
  let pen = {x: mix(rest.x, wx, grab), y: mix(rest.y, wy, grab), a: mix(rest.a, 128, grab), s: mix(rest.s, 1.15, grab)};
  pen = {...pen, x: pen.x + leave * 900, y: pen.y + leave * 500};
  if (t > 7.9) pen = {x: mix(rest.x + 500, rest.x, home), y: mix(rest.y + 160, rest.y, home), a: rest.a, s: rest.s};
  const lift = t > 7.9 ? (1 - home) * 0.8 : Math.sin(Math.min(grab, 1) * Math.PI) + leave;

  /* words */
  const count = Math.max(1, [...LEFT, ...RIGHT].filter((_, i) => t >= startOf(i)).length);
  const today = [...LEFT, ...RIGHT].filter((s) => s.endsWith("|T")).length;
  const hookOut = ramp(t, [1.4, 1.75]);
  const pill = ramp(t, [2.0, 2.35], out) * (1 - ramp(t, [7.95, 8.2]));
  const swap = ramp(t, [7.0, 7.3]);
  const bump = 1 + 0.07 * Math.max(0, 1 - Math.abs(t - 5.68) / 0.16);
  const end = (d) => { const k = ramp(t, [8.3 + d, 8.8 + d], out); return {opacity: k, translate: `0px ${mix(36, 0, k)}px`}; };
  const glow = Math.max(1 - push, back);
  const stack = {position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", outline: "1px solid transparent"};
  const thick = mix(18, 30, up);
  const shift = (dx, dy) => plane(quad.map(([x, y]) => [x + dx, y + dy])).css;
  const eyebrow = {display: "inline-block", font: "600 36px/1.25 Poppins", letterSpacing: ".1em", color: PINK, borderBottom: "4px solid", paddingBottom: 13};

  return (
    <AbsoluteFill style={{background: "#eee", overflow: "hidden", color: INK}}>
      <Photo zoom={1 + 0.004 * t + 0.14 * up} blur={up * 13} dim={1 - 0.1 * up} />
      <AbsoluteFill style={{opacity: glow, background: "radial-gradient(ellipse 860px 500px at 30% 22%,#fffaf7e6 35%,#fffaf700 100%)"}} />

      <div style={{...stack, transform: shift(8, 44), background: "#32000f", filter: "blur(28px)", opacity: 0.55}} />
      <div style={{...stack, transform: shift(-3, thick + 8), background: "#32000f", filter: "blur(7px)", opacity: 0.45}} />
      {Array.from({length: 9}, (_, i) => <div key={i} style={{...stack, transform: shift(-(9 - i) * 0.3, (9 - i) * thick / 9), background: i % 2 ? "#cfc8ca" : "#f1edee"}} />)}
      <div style={{...stack, transform: pl.css, boxSizing: "border-box", padding: "88px 70px 0 92px", background: "linear-gradient(200deg,#fff 0,#fbfafa 45%,#f1eff0 100%)"}}><Page t={t} /></div>

      <Pen x={pen.x} y={pen.y} angle={pen.a} size={pen.s} lift={lift} />

      {/* hook */}
      {hookOut < 1 && <div style={{position: "absolute", left: 76, top: 236, opacity: 1 - hookOut, translate: `0px ${-60 * hookOut}px`}}>
        <div style={eyebrow}>THE COMPASSIONATE PLANNER</div>
        <div style={{font: "900 164px/.94 Playfair", letterSpacing: "-.03em", marginTop: 10, whiteSpace: "nowrap"}}>
          Your brain<br />has <span style={{display: "inline-block", color: PINK, scale: String(1 + 0.06 * Math.sin(Math.PI * interpolate(t, [0.35, 0.95], [0, 1], clamp)))}}>47</span> tabs<br />open.
        </div>
      </div>}

      {/* tab counter */}
      {pill > 0 && <div style={{position: "absolute", left: 0, right: 0, top: 176, display: "flex", justifyContent: "center", opacity: pill, translate: `0px ${mix(-50, 0, pill)}px`, scale: String(bump)}}>
        <div style={{position: "relative", height: 104, width: mix(430, 850, swap), borderRadius: 52, background: PINK, border: "2px solid #ffd3e2", color: "#fff", font: "600 46px/100px Poppins", textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", boxShadow: "0 10px 28px #4a001f55"}}>
          <div style={{position: "absolute", inset: 0, opacity: 1 - Math.min(1, swap * 2), fontVariantNumeric: "tabular-nums"}}>{count} {count === 1 ? "tab" : "tabs"} open</div>
          <div style={{position: "absolute", inset: 0, opacity: Math.max(0, swap * 2 - 1)}}>{today} for today. The rest can wait.</div>
        </div>
      </div>}

      {/* ending */}
      {t > 8.2 && <div style={{position: "absolute", left: 76, top: 236}}>
        <div style={{...eyebrow, ...end(0)}}>THE COMPASSIONATE PLANNER</div>
        <div style={{font: "italic 800 176px/.96 Playfair", letterSpacing: "-.02em", color: PINK, marginTop: 14, whiteSpace: "nowrap", ...end(0.08)}}>Let’s close<br />a few.</div>
        <div style={{font: "500 40px/1.3 Poppins", marginTop: 44, ...end(0.2)}}>soulfulhorizons.co.uk</div>
      </div>}
    </AbsoluteFill>
  );
};

registerRoot(() => <Composition id="BrainDump" component={Reel} durationInFrames={300} fps={30} width={1080} height={1920} />);
