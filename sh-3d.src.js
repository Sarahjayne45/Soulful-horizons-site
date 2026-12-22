/* Soulful Horizons 3D layer. Source for sh-3d.js (bundled with three.js).
   Rebuild: npx esbuild sh-3d.src.js --bundle --minify --format=iife --outfile=sh-3d.js
   Only runs when motion is on and WebGL works; otherwise the page keeps its flat version. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Points, Group, BufferGeometry, BufferAttribute,
  PlaneGeometry, BoxGeometry, SphereGeometry, ShaderMaterial, MeshBasicMaterial, CanvasTexture,
  Color, Vector2, Vector3, BackSide, AdditiveBlending, LinearSRGBColorSpace, ColorManagement
} from 'three';
ColorManagement.enabled = false;   /* brand hexes go to screen untouched */

const root = document.documentElement;
const $ = i => document.getElementById(i);
const clamp = v => Math.min(1, Math.max(0, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const io = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const inq = t => t * t * t;
const lerp = (a, b, t) => a + (b - a) * t;
const BLACK = '#000000', WHITE = '#ffffff', WARM = '#f7f5f3', MAGENTA = '#d32560', BLUSH = '#ecc4c0', CHARCOAL = '#524f52';

const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: false };
addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return; mouse.on = true;
  mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = 1 - e.clientY / innerHeight * 2;
}, { passive: true });

function makeRenderer(canvas, alpha) {
  const r = new WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
  r.outputColorSpace = LinearSRGBColorSpace;
  return r;
}
function progress(el) {
  const r = el.getBoundingClientRect();
  return { p: clamp(-r.top / (r.height - innerHeight)), seen: r.bottom > 0 && r.top < innerHeight };
}
/* if a device can't keep up, soften the resolution instead of stuttering */
let quality = 1, slow = 0;
function sizer(renderer, camera, stage) {
  let w = 0, h = 0, k = 0;
  return () => {
    const W = stage.clientWidth, H = stage.clientHeight;
    if (W === w && H === h && k === quality) return; w = W; h = H; k = quality;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, W < 800 ? 2 : 1.6) * quality);
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  };
}

/* ─────────── 1. Sarah, in pieces ─────────── */
function pieces(img) {
  const track = $('pieces'), stage = track.querySelector('.gl-stage');
  const N = innerWidth < 900 ? 230 : 300, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, N, N);
  const d = x.getImageData(0, 0, N, N).data, pos = [], far = [], ink = [], seed = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, a = d[k + 3] / 255; if (a < .5) continue;
    const u = i / N, v = j / N, lum = (d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11) / 255;
    /* the cutout is cropped at its edges: let the dots thin out there */
    const edge = Math.min(1, (1 - u) * 5, (1 - v) * 4.5, u * 5 + (v < .75 ? 1 : 0)); if (edge < Math.random() * 1.05) continue;
    const s = (.075 + Math.pow(clamp((1 - lum - .1) / .72), .72) * .95) * edge; if (s < .06) continue;
    const dx = (u - .47) / .46, dy = (v - .5) / .56, r2 = Math.min(1, dx * dx + dy * dy);
    const jx = (Math.random() - .5) * .9 / N, jy = (Math.random() - .5) * .9 / N;
    pos.push((u + jx - .5) * 2, (.5 - v - jy) * 2, (1 - r2) * .3 - (1 - lum) * .05);
    const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1), R = 1.6 + Math.random() * 3.2;
    far.push(R * Math.sin(ph) * Math.cos(th) + 1.4, R * Math.cos(ph) * .8, R * Math.sin(ph) * Math.sin(th) * .8);
    ink.push(s); seed.push(Math.random());
  }
  const g = new BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new BufferAttribute(new Float32Array(a), s));
  A('position', pos, 3); A('far', far, 3); A('ink', ink, 1); A('seed', seed, 1);
  const m = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uOut: { value: 0 }, uT: { value: 0 }, uPx: { value: 1 }, uM: { value: new Vector2(9, 9) } },
    vertexShader: `
      attribute vec3 far; attribute float ink, seed; uniform float uOut,uT,uPx; uniform vec2 uM; varying float vA;
      void main(){
        float order = (position.x*.5+.5)*.5 + seed*.22;            /* she goes from left to right, like wind */
        float t = smoothstep(order, order+.28, uOut);
        vec3 p = mix(position, far, t*t);
        float mid = t*(1.-t)*4.;
        p.x += mid*.35*sin(seed*40.+position.y*5.); p.y += mid*.4*cos(seed*31.+position.x*4.);
        p += t*.09*vec3(sin(uT*.3+seed*50.),cos(uT*.24+seed*70.),0.);
        vec2 away = p.xy-uM; float l = length(away);
        float push = smoothstep(.5,0.,l)*(1.-t);
        p.xy += vec2(sin(uT*1.4+seed*40.),cos(uT*1.2+seed*60.))*push*.045; p.z += push*seed*.4;
        vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
        gl_PointSize = uPx*ink*mix(1.,.75+seed*1.5,t)/-mv.z;
        vA = 1.-t*.45*seed-smoothstep(.75,1.,t)*.4;
      }`,
    fragmentShader: `varying float vA; void main(){ float r=length(gl_PointCoord-.5); float a=smoothstep(.5,.4,r); if(a<.02)discard; gl_FragColor=vec4(0.,0.,0.,a*vA); }`
  });
  const scene = new Scene(), cam = new PerspectiveCamera(35, 1, .1, 50), pts = new Points(g, m); pts.frustumCulled = false; scene.add(pts);
  const ren = makeRenderer(stage.querySelector('canvas'), true), fit = sizer(ren, cam, stage);
  const t1 = $('pc1'), t2 = $('pc2'), t3 = $('pc3');
  return time => {
    const { p, seen } = progress(track); if (!seen) return; fit();
    const wide = cam.aspect > 1;
    const out = io(seg(p, .2, .52)) * (1 - io(seg(p, .62, .88)));
    m.uniforms.uOut.value = out; m.uniforms.uT.value = time;
    const dist = wide ? 3.9 : 3.5 / Math.min(1, cam.aspect * 1.42);
    pts.position.set(wide ? .72 * cam.aspect / 1.6 : 0, wide ? -.05 : -.42 * dist / 5.4, 0);
    pts.rotation.y = mouse.x * .42 + Math.sin(time * .25) * .07 + lerp(0, -.5, out);
    pts.rotation.x = -mouse.y * .16;
    cam.position.set(0, 0, dist - seg(p, .62, 1) * .3);
    const hh = Math.tan(cam.fov * Math.PI / 360) * cam.position.z;
    if (mouse.on) m.uniforms.uM.value.set(mouse.x * hh * cam.aspect - pts.position.x, mouse.y * hh - pts.position.y);
    m.uniforms.uPx.value = ren.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)) * (2 / N) * 1.45;
    t1.style.opacity = 1 - seg(p, .56, .62); t2.style.opacity = seg(p, .24, .3) * (1 - seg(p, .56, .62));
    t3.style.opacity = seg(p, .72, .82);
    ren.render(scene, cam);
  };
}

/* ─────────── 2. The box, the horizon, the doors ─────────── */
function wallTexture(text, shade, ax = .5, ay = .5, fill = .82) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = WARM; x.fillRect(0, 0, S, S);
  /* corners darken, so it reads as a room and not a slide */
  const v = x.createRadialGradient(S / 2, S / 2, S * .2, S / 2, S / 2, S * .74);
  v.addColorStop(0, 'rgba(82,79,82,0)'); v.addColorStop(1, 'rgba(82,79,82,.55)'); x.fillStyle = v; x.fillRect(0, 0, S, S);
  if (shade) { x.fillStyle = `rgba(82,79,82,${shade})`; x.fillRect(0, 0, S, S); }
  x.strokeStyle = CHARCOAL; x.lineWidth = 5; x.strokeRect(2, 2, S - 4, S - 4);
  x.fillStyle = BLACK; x.textAlign = 'center'; x.textBaseline = 'middle';
  const lines = text.split('|'); let fs = 260;
  const font = () => x.font = `900 ${fs}px "Playfair Display", Georgia, serif`;
  font(); while (Math.max(...lines.map(l => x.measureText(l).width)) > S * fill) { fs -= 6; font(); }
  lines.forEach((l, i) => x.fillText(l, S * ax, S * ay + (i - (lines.length - 1) / 2) * fs * .95));
  const t = new CanvasTexture(c); t.anisotropy = 8; return t;
}
function doorTexture(word, bg, fg, style) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1072; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 1072);
  x.save(); x.translate(256, 536); x.rotate(-Math.PI / 2); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  let fs = 460; do { fs -= 6; x.font = `${style} ${fs}px "Playfair Display", Georgia, serif`; } while (x.measureText(word).width > 900 || fs > 430);
  x.fillText(word, 0, 10); x.restore();
  x.fillStyle = fg; x.beginPath(); x.arc(462, 580, 15, 0, 7); x.fill();
  const t = new CanvasTexture(c); t.anisotropy = 8; return t;
}

/* sky(): sun, glow, mountain ridges. Used for the dome AND the water's reflection. */
const SKY = `
  uniform vec3 uTint; uniform float uSun, uGlow, uR;
  float h1(float n){return fract(sin(n*127.1)*43758.5453);}
  float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
  float ridge(float a,float s){return n1(a*7.+s)*.6+n1(a*17.+s*2.)*.28+n1(a*41.+s)*.12;}
  vec3 sky(vec3 d, float soft){
    float az=atan(d.x,-d.z); float el=d.y;
    vec2 s=vec2(az*.98, el-uSun); float r=length(s);
    vec3 c=uTint*(.62*exp(-r*3.4)+.22*exp(-abs(el)*7.))*uGlow;
    c=mix(c,uTint,smoothstep(uR+.002+soft*.03,uR-.002-soft*.03,r)*uGlow);
    float e=.0015+soft*.012;
    float m1=.018+.105*ridge(az,3.)*smoothstep(.05,.75,abs(az)+.18);
    c=mix(c,uTint*.2*uGlow,smoothstep(m1+e,m1-e,el));
    float m2=.006+.07*ridge(az*1.3,11.)*smoothstep(.12,.9,abs(az)+.1);
    c=mix(c,uTint*.07*uGlow,smoothstep(m2+e,m2-e,el));
    return c;
  }`;

function world() {
  const track = $('world'), stage = track.querySelector('.gl-stage'), split = $('split');
  const scene = new Scene(), cam = new PerspectiveCamera(75, 1, .05, 400);
  const ren = makeRenderer(stage.querySelector('canvas'), false), fit = sizer(ren, cam, stage);
  ren.setClearColor(BLACK);
  const U = { uTint: { value: new Color(WARM) }, uSun: { value: -.3 }, uGlow: { value: 0 }, uR: { value: .2 }, uT: { value: 0 } };

  const dome = new Mesh(new SphereGeometry(200, 48, 32), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: U,
    vertexShader: `varying vec3 vD; void main(){ vD=(modelMatrix*vec4(position,0.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 vD; ${SKY} void main(){ gl_FragColor=vec4(sky(normalize(vD),0.),1.); }`
  }));
  scene.add(dome);

  /* two doors */
  const DW = 2.1, DH = 4.4, DZ = -17;
  const mk = (word, bg, fg, style, light, side) => {
    const g = new Group(), col = new Color(light);
    const glow = new Mesh(new PlaneGeometry(15, 15), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { c: { value: col }, a: { value: 0 } },
      vertexShader: `varying vec2 v; void main(){ v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 v; uniform vec3 c; uniform float a; void main(){ vec2 q=abs(v)-vec2(.07,.147); float d=length(max(q,0.)); gl_FragColor=vec4(c*exp(-d*13.)*a*smoothstep(.5,.3,length(v)),1.); }`
    })); glow.position.set(0, DH / 2, -.3); g.add(glow);
    const light_ = new Mesh(new PlaneGeometry(DW, DH), new MeshBasicMaterial({ color: WHITE })); light_.position.set(0, DH / 2, -.06); g.add(light_);
    const fm = new MeshBasicMaterial({ color: col }), F = (w, h, x, y) => { const b = new Mesh(new BoxGeometry(w, h, .34), fm); b.position.set(x, y, 0); g.add(b); };
    F(.13, DH + .13, -DW / 2 - .065, DH / 2 + .065); F(.13, DH + .13, DW / 2 + .065, DH / 2 + .065); F(DW + .26, .13, 0, DH + .065);
    const hinge = new Group(); hinge.position.set(-DW / 2 * side, 0, .06);
    const tex = doorTexture(word, bg, fg, style), face = new MeshBasicMaterial({ map: tex }), rim = new MeshBasicMaterial({ color: col });
    const leaf = new Mesh(new BoxGeometry(DW, DH, .1), [rim, rim, rim, rim, face, rim]); leaf.position.set(DW / 2 * side, DH / 2, 0);
    hinge.add(leaf); g.add(hinge); scene.add(g);
    return { g, hinge, face, rim, glow, light: col, side, open: .2, want: .2 };
  };
  const doors = [mk('LOUD', MAGENTA, WHITE, '900', MAGENTA, 1), mk('quiet', BLUSH, BLACK, 'italic 400', BLUSH, -1)];

  /* water: every pixel reflects the sky and both doors */
  const W = { ...U, uD0: { value: new Vector3() }, uD1: { value: new Vector3() }, uC0: { value: doors[0].light }, uC1: { value: doors[1].light }, uZ: { value: DZ } };
  const sea = new Mesh(new PlaneGeometry(400, 400), new ShaderMaterial({
    uniforms: W,
    vertexShader: `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      varying vec3 vP; uniform float uT,uZ; uniform vec3 uD0,uD1,uC0,uC1; ${SKY}
      vec2 wave(vec2 p){ vec2 g=vec2(0.); float a=1.; mat2 m=mat2(.8,.6,-.6,.8); 
        for(int i=0;i<5;i++){ float ph=p.y*1.3+uT*(.55+float(i)*.12); g+=a*vec2(cos(p.x*1.1+ph)*.5,cos(ph+sin(p.x*.7))); p=m*p*1.75; a*=.62; } return g; }
      vec3 door(vec3 o,vec3 r,vec3 D,vec3 c){ /* D = x, height above water, brightness */
        if(r.z>-.001) return vec3(0.); float t=(uZ-o.z)/r.z; if(t<0.) return vec3(0.); vec3 h=o+r*t;
        float x=smoothstep(1.45,1.0,abs(h.x-D.x)), y=smoothstep(D.y+.9,D.y-.2,h.y);
        float halo=exp(-abs(h.x-D.x)*.75)*exp(-max(h.y-D.y,0.)*.6)*.28;
        return c*(x*y+halo)*D.z; }
      void main(){
        vec3 v=vP-cameraPosition; float dist=length(v); v/=dist;
        vec2 w=wave(vP.xz*vec2(.9,1.5))*.042/(1.+dist*.035);
        vec3 n=normalize(vec3(w.x,1.,w.y)); vec3 r=reflect(v,n); r.y=abs(r.y)+.0005;
        float f=.32+.68*pow(1.-max(dot(-v,n),0.),3.);
        vec3 c=sky(r,1.)*f*.92+(door(vP,r,uD0,uC0)+door(vP,r,uD1,uC1))*(.35+.65*f);
        c=mix(c,uTint*.07*uGlow,smoothstep(70.,190.,dist));
        gl_FragColor=vec4(c,1.);
      }`
  })); sea.rotation.x = -Math.PI / 2; scene.add(sea);

  /* the box: five walls, each hinged where it would really fall */
  const B = 6, box = new Group(); scene.add(box);
  const wall = (text, shade, px, py, pz, build, ...at) => {
    const h = new Group(); h.position.set(px, py, pz);
    const dark = new MeshBasicMaterial({ color: CHARCOAL }), inside = new MeshBasicMaterial({ map: wallTexture(text, shade, ...at) });
    const m = new Mesh(new BoxGeometry(B, B, .08), [dark, dark, dark, dark, inside, dark]);
    build(m); h.add(m); box.add(h); return h;
  };
  const front = wall("Don't|make|a fuss.", 0, 0, 0, -B / 2, m => m.position.set(0, B / 2, 0));
  const left = wall('Be|agreeable.', .1, -B / 2, 0, 0, m => { m.position.set(0, B / 2, 0); m.rotation.y = Math.PI / 2; }, .7, .5, .5);
  const right = wall('Say|sorry|first.', .1, B / 2, 0, 0, m => { m.position.set(0, B / 2, 0); m.rotation.y = -Math.PI / 2; }, .3, .5, .5);
  const top = wall('Keep|everyone|comfortable.', .2, 0, B, B / 2, m => { m.position.set(0, 0, -B / 2); m.rotation.x = Math.PI / 2; }, .5, .74, .6);
  const floor = wall('Good girl.', .16, 0, .05, 0, m => { m.rotation.x = -Math.PI / 2; }, .5, .2, .6);

  const caps = [['wc1', -1, .13], ['wc2', .3, .43], ['wc3', .47, .59], ['wc4', .76, 2]].map(([i, a, b]) => [$(i), a, b]);
  const links = [$('goLoud'), $('goQuiet')]; let hover = -1, leaving = -1, leaveT = 0;
  const veil = $('veil');
  links.forEach((a, i) => {
    a.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') hover = i; });
    a.addEventListener('pointerleave', () => { if (hover === i) hover = -1; });
    a.addEventListener('focus', () => { hover = i; }); a.addEventListener('blur', () => { if (hover === i) hover = -1; });
    a.addEventListener('click', e => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
      e.preventDefault(); if (leaving >= 0) return;
      leaving = i; leaveT = performance.now(); veil.style.background = i ? BLUSH : MAGENTA;
      setTimeout(() => { location.href = a.href; }, 1500);
    });
  });
  addEventListener('pageshow', e => { if (e.persisted) { leaving = -1; veil.style.opacity = 0; } });

  const look = new Vector3(), v = new Vector3(), cream = new Color(WARM);
  return (time, dt) => {
    const { p, seen } = progress(track); if (!seen) return; fit();
    const tall = cam.aspect < 1, spread = tall ? 1.62 : 4.1;
    U.uT.value = time;

    /* the box tightens, then gives */
    const squeeze = 1 - .16 * io(seg(p, 0, .15)); box.scale.setScalar(squeeze);
    const fall = (a, b) => { const t = seg(p, a, b); return t < .82 ? inq(t / .82) : 1 - Math.sin((t - .82) / .18 * Math.PI) * .035; };
    front.rotation.x = -Math.PI / 2 * fall(.17, .33);
    left.rotation.z = Math.PI / 2 * fall(.2, .36); right.rotation.z = -Math.PI / 2 * fall(.21, .37);
    top.rotation.x = Math.PI * .8 * io(seg(p, .15, .33));
    box.position.y = .04 - 1.1 * io(seg(p, .4, .52)); box.visible = p < .53;

    U.uGlow.value = seg(p, .17, .4);
    U.uR.value = tall ? .22 : .165; U.uSun.value = lerp(-.24, tall ? .12 : .085, io(seg(p, .24, .74)));

    const go = io(seg(p, .4, .8));
    cam.fov = lerp(tall ? 90 : 84, tall ? 62 : 42, io(seg(p, .3, .75)));
    const z1 = tall ? -5.4 : -4.2;
    cam.position.set(mouse.x * lerp(.22, .7, go), lerp(2.55 * squeeze, 2.1, go) + mouse.y * .16 + Math.sin(p * 9) * .05, lerp(tall ? 2.5 : 2.45, z1, go));
    look.set(mouse.x * .3, lerp(2.6 * squeeze, tall ? 2.0 : 2.45, go), -30);
    look.y = lerp(cam.position.y, look.y, 1);

    const rise = doors.map((_, i) => io(seg(p, .56 + i * .05, .74 + i * .05)));
    doors.forEach((d, i) => {
      const hot = hover === i || leaving === i;
      d.want = leaving === i ? 1.75 : hot ? 1.0 : .2 + Math.sin(time * .7 + i * 2) * .035;
      d.open += (d.want - d.open) * (1 - Math.exp(-dt * (hot ? 4 : 3)));
      d.g.position.set((i ? 1 : -1) * spread / (tall ? 1 : 1) , lerp(-DH - .6, 0, rise[i]), DZ);
      d.g.rotation.y = (i ? -1 : 1) * (tall ? .16 : .3); d.g.visible = rise[i] > 0;
      d.hinge.rotation.y = -d.open * d.side;                          /* opens towards us */
      const shade = lerp(1, .55, Math.min(1, d.open / 1.6)); d.face.color.setScalar(shade);
      d.glow.material.uniforms.a.value = rise[i] * (.12 + d.open * .3);
      (i ? W.uD1 : W.uD0).value.set(d.g.position.x, Math.max(0, d.g.position.y + DH), rise[i] * (.5 + d.open * .32));
    });
    /* the whole sky takes the colour of the door she's looking at */
    const pick = leaving >= 0 ? leaving : hover;
    U.uTint.value.lerp(pick >= 0 && rise[pick] > .6 ? doors[pick].light : cream, 1 - Math.exp(-dt * 2.6));

    if (leaving >= 0) {
      const t = clamp((performance.now() - leaveT) / 1400), e = io(t);
      cam.position.lerp(v.set(doors[leaving].g.position.x, 2.2, DZ + .3), e);
      look.x = lerp(look.x, doors[leaving].g.position.x, Math.min(1, e * 1.6));
      if (e > .02) look.z = lerp(-30, DZ - 12, e);
      veil.style.opacity = seg(t, .62, 1);
    }
    cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    caps.forEach(([el, a, b]) => { const o = seg(p, a, a + .035) * (1 - seg(p, b - .025, b)) * (leaving < 0 ? 1 : 1 - seg(performance.now() - leaveT, 0, 350)); el.style.opacity = o; el.style.visibility = o ? 'visible' : 'hidden'; });
    links.forEach((a, i) => {
      const on = p > .78 && leaving < 0; a.style.visibility = on ? 'visible' : 'hidden'; a.style.opacity = seg(p, .78, .84) * (leaving < 0 ? 1 : 0);
      const X = doors[i].g.position.x, w = stage.clientWidth, h = stage.clientHeight;
      const q = (x, y) => { v.set(x, y, DZ).project(cam); return [(v.x * .5 + .5) * w, (.5 - v.y * .5) * h]; };
      const [l, t] = q(X - DW / 2, DH), [r, b] = q(X + DW / 2, 0);
      a.style.left = l + 'px'; a.style.top = t + 'px'; a.style.width = r - l + 'px'; a.style.height = b - t + 'px';
    });
    ren.render(scene, cam);
  };
}

/* ─────────── 3. the tiny website flinches ─────────── */
function flinch() {
  const site = $('flinch'), track = $('track'); let x = 0, y = 0;
  return (time, dt) => {
    const { p, seen } = progress(track); if (!seen) return;
    const k = 1 - seg(p, .04, .3), near = Math.max(0, 1 - Math.hypot(mouse.x, mouse.y) / 1.1);
    const e = 1 - Math.exp(-dt * 5);
    x += (mouse.x * near * k - x) * e; y += (mouse.y * near * k - y) * e;
    const idle = k * 1.6;
    site.style.transform = k > 0 ? `translate3d(${-x * 150}px,${y * 110}px,${-(Math.abs(x) + Math.abs(y)) * 260}px) rotateY(${(x * 70 + Math.sin(time * .6) * idle).toFixed(2)}deg) rotateX(${(y * 60 + Math.cos(time * .5) * idle).toFixed(2)}deg)` : '';
  };
}

async function boot() {
  if (!root.classList.contains('live')) return;
  const t = document.createElement('canvas'); if (!(t.getContext('webgl2'))) return;
  await Promise.all([document.fonts.load('900 60px "Playfair Display"'), document.fonts.load('italic 400 60px "Playfair Display"')]).catch(() => {});
  const jobs = [flinch()];
  root.classList.add('gl');
  try { jobs.push(world()); } catch (e) { root.classList.remove('gl'); console.warn('3D off:', e); return; }
  const img = $('her');
  try { await img.decode(); jobs.push(pieces(img)); root.classList.add('gl-face'); } catch (e) { console.warn('Portrait particles off:', e); }
  dispatchEvent(new Event('resize'));
  if (location.hash.length > 1) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView({ behavior: 'instant' }); }
  let last = performance.now();
  (function loop(now) {
    const raw = now - last, dt = Math.min(.05, Math.max(0, raw / 1000)); last = now;
    if (raw < 400) { slow += raw > 26 ? 1 : -1.5; if (slow < 0) slow = 0; if (slow > 45 && quality > .5) { quality -= .17; slow = 0; } }
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 3.5)); mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 3.5));
    if (!document.hidden) jobs.forEach(j => j(now / 1000, dt));
    requestAnimationFrame(loop);
  })(last);
}
boot();
