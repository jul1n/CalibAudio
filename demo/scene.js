// La machine en 3D : le livre descend dans la fente, son texte passe devant la tête de lecture,
// et chaque chapitre devient un anneau de la bobine. Au défilement, elle se démonte, puis la bobine
// se déroule en repères. L'image n'est recalculée que si une chose bouge.
import * as THREE from "./vendor/three.module.min.js";

const TITRE = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const FOCALE = 27, PI = Math.PI;
const CENTRE = new THREE.Vector2(1.6, 0), NOYAU = 0.62, PLEINE = 2.62, PLATEAU = 2.75, SOCLE = 0.16, BANDE = 0.42;
const PIVOT = new THREE.Vector3(4.55, 0.98, -2.35), BRAS = 3.4;
const LIVRE = { x: -2.75, z: -1.85, l: 1.78, h: 2.9, e: 0.5 };
const MAX = 400, LONG = 10, HAUT = 7; // tableau des repères : barre la plus longue, hauteur totale
export const COULEURS = ["#E0561F", "#EFA92C", "#F3E3C3", "#8A4320", "#8C9440", "#2C7F7B"];
const PAPIERS = {
  clair: { ombre: 0.34, ciel: 1.15, lampe: 2.1, reflet: 0.62 },
  sombre: { ombre: 0.5, ciel: 0.75, lampe: 1.7, reflet: 0.42 },
};
// Vues du récit : la machine, le livre, la tête, l'éclaté, la bobine, les repères. l et h : étendue à faire tenir.
const VUES = [
  { az: -0.1, site: 0.86, x: 0.1, y: 0.05, z: 0.35, l: 11.9, h: 8 },
  { az: -0.3, site: 0.42, x: -2.9, y: 1.25, z: -0.6, l: 4.4, h: 4.7, sort: 0.35 },
  { az: 0.3, site: 0.55, x: -2.3, y: 0.55, z: 1.9, l: 4.6, h: 3.4, tete: 1 },
  { az: -0.6, site: 0.3, x: 0.1, y: 2.75, z: 0, l: 12.4, h: 11.2, ecl: 1 },
  { az: 0, site: 1.5, x: 1.6, y: 0.5, z: 0, l: 5.4, h: 5.4, chute: 1 },
  { az: 0, site: 1.56, x: 1.6, y: 0.3, z: 0, l: 10.4, h: 7.5, chute: 1, der: 1 },
];
for (const v of VUES) for (const c of ["sort", "tete", "ecl", "chute", "der"]) v[c] ??= 0;

const toile = (l, h) => { const c = document.createElement("canvas"); c.width = l; c.height = h; return [c, c.getContext("2d")]; };
const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const borne = (v, a, b) => Math.min(b, Math.max(a, v));
const ajuste = (x, texte, taille, large, gras = "") => { do x.font = `${gras} ${taille--}px ${TITRE}`; while (x.measureText(texte).width > large && taille > 12); };
function coupe(x, texte, large) {
  if (x.measureText(texte).width <= large) return texte;
  while (texte && x.measureText(`${texte}…`).width > large) texte = texte.slice(0, -1);
  return `${texte.trim()}…`;
}
function lignes(x, texte, large) {
  const out = [""];
  for (const mot of texte.split(" ")) {
    const essai = `${out.at(-1)} ${mot}`.trim();
    if (x.measureText(essai).width > large && out.at(-1)) out.push(mot); else out[out.length - 1] = essai;
  }
  return out;
}
function plaque(l, p, h, r, biseau = 0.06) { // boîte à coins ronds, dessus à y = 0
  const s = new THREE.Shape(), a = l / 2 - biseau, b = p / 2 - biseau;
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, PI / 2);
  s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, PI / 2, PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, PI, 1.5 * PI);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * biseau, bevelSize: biseau, bevelThickness: biseau, bevelSegments: 4, curveSegments: 14 });
  return g.rotateX(-PI / 2).translate(0, -h + biseau, 0);
}

function couverture({ titre, auteur, image, fond = "#7A3B1D", encre = "#FFF1D6" }) {
  const [c, x] = toile(500, 815);
  if (image) { const h = (500 * image.height) / image.width; x.fillStyle = "#f3ead2"; x.fillRect(0, 0, 500, 815); x.drawImage(image, 0, (815 - h) / 2, 500, h); return c; } // la vraie page de titre
  x.fillStyle = fond; x.fillRect(0, 0, 500, 815);
  x.strokeStyle = x.fillStyle = encre; x.lineWidth = 4; x.textAlign = "center"; x.strokeRect(24, 24, 452, 767);
  x.font = `700 54px ${TITRE}`;
  const l = lignes(x, titre, 400).slice(0, 7);
  l.forEach((t, i) => x.fillText(coupe(x, t, 410), 250, 150 + i * 62));
  x.font = `30px ${TITRE}`; x.fillText(coupe(x, auteur || "", 400), 250, 170 + l.length * 62);
  return c;
}
function grain(l, h, fond, traits) { // aluminium brossé, placage de noyer
  const [c, x] = toile(l, h); x.fillStyle = fond; x.fillRect(0, 0, l, h);
  let g = 7; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647;
  traits(x, alea); const t = texture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function creerScene(hote, { reduit, surTour, surChoix, surLivre, surVitesse, surLacher }) {
  const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  rendu.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.PCFShadowMap;
  rendu.localClippingEnabled = true;
  const el = rendu.domElement;
  el.setAttribute("aria-hidden", "true");
  const monde = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOCALE, 1, 0.5, 80);

  /* ---- Lumière ---- */
  { // petit studio, pour les reflets du métal
    const studio = new THREE.Scene(), boite = new THREE.BoxGeometry();
    const pose = (c, x, y, z, a, b, d) => { const m = new THREE.Mesh(boite, new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.scale.set(a, b, d); studio.add(m); };
    pose("#9fb2c4", 0, 0, 0, 20, 20, 20); pose("#ffffff", -4, 8, 2, 6, 0.3, 7); pose("#ffffff", 7, 3, 3, 0.3, 5, 4); pose("#3b5269", 0, -8, 0, 18, 0.3, 18);
    const four = new THREE.PMREMGenerator(rendu);
    monde.environment = four.fromScene(studio, 0.03).texture; four.dispose();
  }
  const ciel = new THREE.HemisphereLight(0xffffff, 0xcdd9e4, 1), lampe = new THREE.DirectionalLight(0xfff3df, 2);
  lampe.position.set(-6, 11, 5); lampe.castShadow = true; lampe.shadow.mapSize.set(2048, 2048); lampe.shadow.bias = -0.0005; lampe.shadow.normalBias = 0.025; lampe.shadow.radius = 3;
  Object.assign(lampe.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 2, far: 26 });
  monde.add(ciel, lampe);

  /* ---- Corps de la machine : caisse en noyer, façade et platine en aluminium brossé ---- */
  const mat = (color, roughness = 0.5, metalness = 0, plus) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...plus });
  const alu = grain(1024, 1024, "#dcd6ca", (x, a) => { for (let i = 0; i < 5200; i++) { x.fillStyle = a() > 0.5 ? "rgba(255,255,255,.2)" : "rgba(70,62,52,.1)"; x.fillRect(a() * 1024 - 200, a() * 1024, 160 + a() * 700, 1); } });
  const bois = grain(1024, 256, "#70401f", (x, a) => { for (let i = 0; i < 230; i++) { const y = a() * 256, f = a() * 9, v = a(); x.strokeStyle = v > 0.45 ? `rgba(38,16,5,${0.12 + a() * 0.3})` : `rgba(196,122,62,${0.08 + a() * 0.18})`; x.lineWidth = 0.6 + a() * 2.4; x.beginPath(); for (let k = 0; k <= 1024; k += 32) x.lineTo(k, y + Math.sin((k / 1024) * 2 * PI + f) * (3 + v * 7) + Math.sin((k / 512) * 2 * PI + f * 3) * 2); x.stroke(); } });
  alu.repeat.set(0.11, 0.11); bois.repeat.set(0.16, 0.45);
  const platine = mat("#ffffff", 0.42, 0.35, { map: alu }), noyer = mat("#ffffff", 0.5, 0, { map: bois }), nuit = mat("#1d1714", 0.5), metal = mat("#efece6", 0.25, 0.65), orange = mat("#e0561f", 0.45), noir = mat("#120d0a", 0.8), brun = mat("#4a2a18", 0.6);
  const corps = new THREE.Group(), interieur = new THREE.Group(), dessus = new THREE.Group(); monde.add(corps, interieur, dessus);
  const poser = (g, m, x = 0, y = 0, z = 0, parent = dessus) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const cyl = (r, h, n = 48, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n).translate(0, h / 2, 0);
  const plat = (l, p, map, x, y, z, parent, plus) => { const o = poser(new THREE.PlaneGeometry(l, p).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, ...plus }), x, y, z, parent); o.castShadow = o.receiveShadow = false; return o; };
  const sol = poser(new THREE.PlaneGeometry(90, 90).rotateX(-PI / 2), new THREE.ShadowMaterial({ color: "#2a0f02" }), 0, -1.32, 0, monde); sol.castShadow = false;
  const paroi = (l, h, p, x, y, z) => { const g = new THREE.BoxGeometry(l, h, p), u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? p : l), u.getY(i) * h); return poser(g, noyer, x, y, z, corps); };
  paroi(10.4, 1, 0.26, 0.1, -0.66, -3.1); paroi(0.26, 1, 6.46, -4.97, -0.66, 0); paroi(0.26, 1, 6.46, 5.17, -0.66, 0);
  poser(new THREE.BoxGeometry(10.2, 0.1, 6.3), brun, 0.1, -1.1, 0, corps); poser(new THREE.BoxGeometry(9.88, 0.98, 0.16), platine, 0.1, -0.66, 3.13, corps);
  for (const x of [-4.2, 4.4]) for (const z of [-2.4, 2.4]) poser(cyl(0.3, 0.2), noir, x, -1.32, z, corps);
  poser(plaque(10.4, 6.46, 0.16, 0.12, 0.03), platine, 0.1);
  poser(plaque(LIVRE.l + 0.4, LIVRE.e + 0.34, 0.07, 0.12, 0.02), nuit, LIVRE.x, 0.06, LIVRE.z);
  poser(plaque(LIVRE.l + 0.12, LIVRE.e + 0.1, 0.02, 0.03, 0.005), noir, LIVRE.x, 0.068, LIVRE.z);
  poser(plaque(0.42, 0.62, 0.62, 0.08, 0.03), nuit, -4.1, 0.62, -0.2);               // sortie du texte
  poser(cyl(0.38, 0.56), metal, -3.7, 0, 1.95); poser(cyl(0.12, 0.66), nuit, -3.7, 0, 1.95);
  poser(cyl(0.24, 0.56), metal, -0.95, 0, 2.11); poser(cyl(0.08, 0.66), nuit, -0.95, 0, 2.11);
  // Tête de lecture : un capot qui se lève sur deux tubes allumés
  poser(plaque(1.75, 0.62, 0.22, 0.1, 0.03), brun, -2.4, 0.22, 2.0);
  const capot = new THREE.Group(); capot.position.set(-2.4, 0, 1.69); dessus.add(capot);
  poser(plaque(1.75, 0.62, 0.5, 0.1, 0.03), nuit, 0, 0.72, 0.31, capot);
  const lueur = mat("#ffb35c", 0.3, 0, { emissive: "#ff7a1c", emissiveIntensity: 0.5 });
  for (const x of [-2.85, -2.4, -1.95]) { poser(cyl(0.1, 0.24, 24, 0.08), lueur, x, 0.22, 2.0); poser(cyl(0.14, 0.04, 24), metal, x, 0.21, 2.0); }
  const voyant = poser(new THREE.SphereGeometry(0.085, 20, 14), mat("#e0561f", 0.4, 0, { emissive: "#ff5a10", emissiveIntensity: 0 }), 0.68, 0.76, 0.17, capot); voyant.castShadow = false;
  const [cVoix, xVoix] = toile(448, 128), tVoix = texture(cVoix);
  plat(1.2, 0.343, tVoix, -0.16, 0.726, 0.31, capot);

  /* ---- Façade : écran ambre et deux VU-mètres ---- */
  const [cEcran, xEcran] = toile(1536, 192), tEcran = texture(cEcran);
  const facade = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.7), new THREE.MeshBasicMaterial({ map: tEcran })); facade.position.set(1.95, -0.66, 3.216); corps.add(facade);
  const aiguilles = [-4.0, -2.2].map((x) => {
    const [c, g] = toile(512, 224); const d = g.createRadialGradient(256, 210, 20, 256, 170, 300); d.addColorStop(0, "#fff0bd"); d.addColorStop(1, "#f2a53a"); g.fillStyle = d; g.fillRect(0, 0, 512, 224);
    g.strokeStyle = g.fillStyle = "#2a1509"; g.textAlign = "center"; g.lineWidth = 5; g.beginPath(); g.arc(256, 330, 230, PI * 1.27, PI * 1.6); g.stroke();
    g.strokeStyle = "#c02c0a"; g.lineWidth = 12; g.beginPath(); g.arc(256, 330, 236, PI * 1.6, PI * 1.73); g.stroke(); g.font = `600 27px ${TITRE}`;
    ["20", "10", "7", "5", "3", "0", "3"].forEach((t, i) => { const a = PI * (1.27 + i * 0.0766); g.fillStyle = i > 4 ? "#b32608" : "#2a1509"; g.fillText(t, 256 + Math.cos(a) * 268, 342 + Math.sin(a) * 268); }); g.fillStyle = "#2a1509"; g.font = `700 34px ${TITRE}`; g.fillText("VU", 256, 200);
    poser(new THREE.BoxGeometry(1.72, 0.8, 0.05), nuit, x, -0.66, 3.2, corps);
    const v = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.7), new THREE.MeshBasicMaterial({ map: texture(c) })); v.position.set(x, -0.66, 3.23); corps.add(v);
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.6).translate(0, 0.42, 0), new THREE.MeshBasicMaterial({ color: "#2a0a02" })); a.position.set(x, -1.0, 3.236); corps.add(a); return a;
  });

  /* ---- Dans la caisse : ce qui travaille vraiment ---- */
  poser(plaque(9.4, 5.5, 0.08, 0.1, 0.02), mat("#6d6a3a", 0.7), 0.1, -0.95, -0.1, interieur);
  [["Calibre", "lit l’EPUB", -3.2, "#8A4320"], ["edge-tts", "texte → MP3", 0.1, "#2C7F7B"], ["FFmpeg", "MP3 → M4B", 3.4, "#E0561F"]].forEach(([nom, role, x, teinte]) => {
    poser(plaque(2.7, 2.3, 0.62, 0.12, 0.05), mat(teinte, 0.5), x, -0.33, 0.6, interieur);
    const [c, g] = toile(640, 512); g.fillStyle = "#fff1d6"; g.textAlign = "center"; g.font = `800 132px ${TITRE}`; ajuste(g, nom, 132, 600, "800"); g.fillText(nom, 320, 240); g.font = `600 70px ${TITRE}`; g.fillText(role, 320, 350); plat(2.5, 2.0, texture(c), x, -0.32, 0.6, interieur);
    for (let i = 0; i < 4; i++) poser(cyl(0.18, 0.5, 24), i % 2 ? metal : orange, x - 0.9 + i * 0.6, -0.95, -1.7, interieur);
  });

  /* ---- Pupitre : les gravures du livre, une par chapitre ---- */
  const lutrin = new THREE.Group(); lutrin.position.set(-2.75, 0.06, 1.42); lutrin.rotation.x = 0.17; dessus.add(lutrin);
  poser(plaque(1.84, 2.5, 0.07, 0.05, 0.015), nuit, 0, 0.07, -1.25, lutrin);
  const papierG = () => mat("#fff6e4", 0.95, 0, { side: THREE.DoubleSide }), fondG = poser(new THREE.PlaneGeometry(1.64, 2.36).rotateX(-PI / 2), papierG(), 0, 0.078, -1.25, lutrin);
  const charniere = new THREE.Group(); charniere.position.set(-0.82, 0.085, -1.25); lutrin.add(charniere);
  const feuille = poser(new THREE.PlaneGeometry(1.64, 2.36).rotateX(-PI / 2), papierG(), 0.82, 0, 0, charniere); charniere.visible = false;
  let tourne = 1;
  const reserve = new Map();

  /* ---- Plateau et bobine ---- */
  const axe = new THREE.Group(); axe.position.set(CENTRE.x, 0, CENTRE.y); monde.add(axe);
  const axeB = new THREE.Group(); axeB.position.copy(axe.position); monde.add(axeB);
  poser(cyl(PLATEAU, SOCLE, 128, PLATEAU - 0.05), nuit, 0, 0, 0, axe);
  { // points de stroboscope : ils rendent la rotation visible
    const n = 72, points = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 10).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: "#e9e4da" }), n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) points.setMatrixAt(i, m.makeTranslation(Math.cos((i / n) * 2 * PI) * (PLATEAU - 0.15), SOCLE + 0.004, Math.sin((i / n) * 2 * PI) * (PLATEAU - 0.15)));
    axe.add(points);
  }
  poser(cyl(NOYAU - 0.02, 0.5), metal, 0, SOCLE, 0, axe); poser(cyl(0.16, 0.26), orange, 0, SOCLE + 0.5, 0, axe);
  for (let i = 0; i < 3; i++) poser(new THREE.BoxGeometry(0.3, 0.03, 0.09).translate(0.36, 0, 0), noir, 0, SOCLE + 0.505, 0, axe).rotation.y = (i * 2 * PI) / 3;

  // Un seul objet pour tous les anneaux : un anneau unité, étiré chapitre par chapitre dans la carte graphique.
  const anneaux = new THREE.InstancedBufferGeometry();
  {
    const p = [], n = [], b = [], idx = [], T = 180;
    const face = (r0, y0, r1, y1, normale) => {
      const d = p.length / 3;
      for (let i = 0; i <= T; i++) { const a = (i / T) * 2 * PI - PI; for (const [r, y] of [[r0, y0], [r1, y1]]) { p.push(a, y, 0); b.push(r); n.push(0, normale, 0); } }
      for (let i = 0; i < T; i++) { const k = d + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    };
    face(1, 1, 0, 1, 1); face(1, 0, 1, 1, 0); face(0, 1, 0, 0, 0);
    anneaux.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); anneaux.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    anneaux.setAttribute("bord", new THREE.Float32BufferAttribute(b, 1)); anneaux.setIndex(idx);
  }
  const aForme = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage), aTeinte = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  const aBarre = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage), uDer = { value: 0 };
  anneaux.setAttribute("aBarre", aBarre); anneaux.setAttribute("aForme", aForme); anneaux.setAttribute("aTeinte", aTeinte); anneaux.instanceCount = 0;
  // position.x est l'angle. uDer déroule chaque anneau : sa courbure diminue jusqu'à devenir une barre longue comme le chapitre.
  const etirer = (s) => {
    s.uniforms.uDer = uDer;
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      attribute vec3 aForme; attribute vec3 aBarre; attribute vec3 aTeinte; attribute float bord; uniform float uDer; varying vec3 vTeinte; varying vec4 vOnde;
      void derouler(out vec3 p, out vec3 n) {
        float milieu = .5 * (aForme.x + aForme.y), demi = .5 * mix(aForme.y - aForme.x, aBarre.z, uDer), q = 1. - uDer * .999;
        float phi = position.x * q, R = mix(6.28318 * milieu, aBarre.x, uDer) / (6.28318 * q), s2 = sin(phi * .5);
        vec2 dehors = vec2(sin(phi), cos(phi));
        vec2 c = vec2(R * dehors.x + uDer * (aBarre.x * .5 - ${(LONG / 2).toFixed(1)}), -2. * R * s2 * s2 + mix(milieu, aBarre.y, uDer)) + (bord * 2. - 1.) * demi * dehors;
        p = vec3(c.x, position.y * mix(aForme.z, aForme.z * .4, uDer), -c.y);
        n = normal.y > .5 ? vec3(0., 1., 0.) : (bord * 2. - 1.) * vec3(dehors.x, 0., -dehors.y);
      }`)
      .replace("#include <beginnormal_vertex>", "vec3 ici, objectNormal; derouler(ici, objectNormal);")
      .replace("#include <begin_vertex>", `vec3 transformed, sens; derouler(transformed, sens);
        vTeinte = aTeinte; vOnde = vec4(position.x, 0., bord, normal.y);`);
  };
  const matAnneaux = mat("#ffffff", 0.5);
  matAnneaux.onBeforeCompile = (s) => {
    etirer(s);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTeinte; varying vec4 vOnde;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb = vTeinte;
        if (vOnde.w > .5) { // l'onde de la voix, gravée tout autour de l'anneau
          float pas = vOnde.x * 28.6479, k = floor(pas), graine = dot(vTeinte, vec3(13., 7., 3.));
          float haut = .12 + .72 * abs(sin(k * .61 + graine) * sin(k * .173 + graine * 2.)), u = abs(vOnde.z - .5) * 2.;
          float w = fwidth(vOnde.z) * 2. + .001, v = abs(fract(pas) - .5);
          float trait = (1. - smoothstep(haut - w, haut + w, u)) * (1. - smoothstep(.26, .34, v));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .012, .004), trait * .62);
          diffuseColor.rgb *= 1. - .5 * smoothstep(1. - min(w * 1.5, .5), 1., u);
        }`);
  };
  const matOmbre = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  matOmbre.onBeforeCompile = (s) => { etirer(s); };
  const bobine = poser(anneaux, matAnneaux, 0, SOCLE, 0, axeB); bobine.frustumCulled = false; bobine.customDepthMaterial = matOmbre;

  /* ---- Bras de lecture ---- */
  poser(cyl(0.42, 0.3), nuit, PIVOT.x, 0, PIVOT.z); poser(cyl(0.2, PIVOT.y + 0.1), metal, PIVOT.x, 0, PIVOT.z);
  const bras = new THREE.Group(); bras.position.copy(PIVOT); bras.rotation.order = "YXZ"; dessus.add(bras);
  poser(new THREE.CylinderGeometry(0.055, 0.055, BRAS + 0.5, 20).rotateZ(PI / 2).translate(BRAS / 2 - 0.3, 0, 0), metal, 0, 0, 0, bras);
  poser(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 32).rotateZ(PI / 2), nuit, -0.5, 0, 0, bras);
  poser(plaque(0.5, 0.26, 0.2, 0.05, 0.03), orange, BRAS, 0.1, 0, bras);
  poser(new THREE.ConeGeometry(0.05, 0.16, 16).rotateX(PI), metal, BRAS, -0.16, 0, bras);

  /* ---- Bouton de vitesse ---- */
  const bouton = new THREE.Group(); bouton.position.set(4.5, 0, 2.5); dessus.add(bouton);
  poser(cyl(0.4, 0.36, 48, 0.36), metal, 0, 0, 0, bouton); poser(new THREE.BoxGeometry(0.07, 0.03, 0.3), orange, 0, 0.365, -0.17, bouton);
  {
    const [c, x] = toile(256, 256); x.translate(128, 128); x.fillStyle = "#2a1509";
    for (let i = 0; i <= 10; i++) { x.save(); x.rotate(((i - 5) / 5) * 2.3); x.fillRect(-3, -122, 6, i % 5 ? 14 : 26); x.restore(); }
    plat(1.28, 1.28, texture(c), 4.5, 0.006, 2.5);
  }

  /* ---- Livre ---- */
  const coupeSol = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.07)]; // suit la platine quand elle se lève
  const pages = mat("#f4e6c8", 0.9, 0, { clippingPlanes: coupeSol, clipShadows: true }), dos = pages.clone(), face = pages.clone();
  face.color.set("#fff");
  const livre = poser(new THREE.BoxGeometry(LIVRE.l, LIVRE.h, LIVRE.e), [pages, dos, pages, pages, face, dos], LIVRE.x, 0, LIVRE.z);

  /* ---- Rubans : le texte avant la tête, le son après ---- */
  const N_PTS = 64;
  function ruban(map) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(N_PTS * 6), n = new Float32Array(N_PTS * 6), u = new Float32Array(N_PTS * 4), idx = [];
    for (let i = 0; i < N_PTS - 1; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(n, 3)); g.setAttribute("uv", new THREE.BufferAttribute(u, 2)); g.setIndex(idx);
    map.wrapS = THREE.RepeatWrapping;
    const m = poser(g, mat("#ffffff", 0.75, 0, { map, side: THREE.DoubleSide })); m.frustumCulled = false;
    return { m, poserPoints(pts, defile, debut) {
      let s = 0;
      for (let i = 0; i < N_PTS; i++) {
        const q = pts[Math.min(i, pts.length - 1)], a = pts[Math.max(0, Math.min(i, pts.length - 1) - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        if (i && i < pts.length) s += Math.hypot(q[0] - a[0], q[1] - a[1]);
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
        for (const j of [0, 1]) { const k = i * 2 + j; p.set([q[0], SOCLE + 0.02 + j * (BANDE - 0.02), q[1]], k * 3); n.set([-dz / l, 0, dx / l], k * 3); u.set([(s - defile) / 2.6, j], k * 2); }
      }
      g.setDrawRange(Math.round(debut * (pts.length - 1)) * 6, Infinity);
      for (const c of ["position", "normal", "uv"]) g.attributes[c].needsUpdate = true;
    } };
  }
  const [cTexte, xTexte] = toile(1024, 166), tTexte = texture(cTexte), [cSon, xSon] = toile(1024, 166);
  xSon.fillStyle = "#fff"; xSon.fillRect(0, 0, 1024, 166); xSon.fillStyle = "#2a1509";
  for (let i = 0; i < 64; i++) { const h = 14 + 120 * Math.abs(Math.sin(i * 0.61 * PI / 1.9525) * Math.cos((i * PI) / 32)); xSon.fillRect(i * 16 + 3, 83 - h / 2, 9, h); }
  const papier = ruban(tTexte); Object.assign(papier.m.material, { emissive: new THREE.Color("#ffffff"), emissiveMap: tTexte, emissiveIntensity: 0.3 });
  const son = ruban(texture(cSon));
  const avantTete = [];
  for (let i = 0; i <= 8; i++) avantTete.push([-4.1, 0.1 + (1.85 * i) / 8]);
  for (let i = 1; i <= 14; i++) { const a = PI - (i / 14) * (PI / 2); avantTete.push([-3.7 + 0.4 * Math.cos(a), 1.95 + 0.4 * Math.sin(a)]); }
  for (let i = 1; i <= 8; i++) avantTete.push([-3.7 + (1.3 * i) / 8, 2.35]);
  function apresTete(r) { // la bande arrive en tangente à la bobine
    const px = -0.95 - CENTRE.x, pz = 2.35, d = Math.hypot(px, pz), a = Math.atan2(pz, px) - Math.acos(borne(r / d, -1, 1)), pts = [];
    for (let i = 0; i <= 10; i++) pts.push([-2.4 + (1.45 * i) / 10, 2.35]);
    const tx = CENTRE.x + r * Math.cos(a), tz = r * Math.sin(a);
    for (let i = 1; i <= 12; i++) pts.push([-0.95 + ((tx + 0.95) * i) / 12, 2.35 + ((tz - 2.35) * i) / 12]);
    return pts;
  }

  /* ---- Fiches des textes ignorés ---- */
  const fiches = [0, 1, 2].map((i) => {
    const [c, x] = toile(420, 260), t = texture(c), m = poser(new THREE.PlaneGeometry(1.36, 0.84).rotateX(-PI / 2), mat("#ffffff", 0.85, 0, { map: t, side: THREE.DoubleSide }));
    m.visible = false; return { m, x, t, vol: 1, but: 1, base: new THREE.Vector3(-3.0 + i * 0.52, 0.012 + i * 0.012, -0.55 + i * 0.6), ry: [0.1, -0.09, 0.05][i] };
  });

  /* ---- État ---- */
  const teintes = new Float32Array(MAX * 3);
  let n = 0, poids = [], barres = [], choisi = 0, sel = [], survol = -1, visible = true, image = 0, avant = 0, deploye = false, parole = false, ecranDit = "", rab = 0, gravureVoulue = "";
  const e = { fait: 0, taille: 0.5, deplie: 0, angle: 0, livreY: 6, bandes: 1, r: NOYAU, onde: -1, regX: 0, regY: 0, defile: 0, bouton: 0, p: 0, lueur: 0, bras: 2, vu: 0 };
  const but = { taille: 0.5, angle: 0, regX: 0, regY: 0, bouton: 0, p: 0, enfonce: 0 };
  let marche = false, allure = 0, elan = 0, suivant = null, vLivre = 0, cadres = [], opaciteSol = 0.3;
  const rayons = new Float32Array(MAX * 2), vue = { ...VUES[0], d: 20, cx: 0.5, cy: 0.5 };

  function calculerAnneaux() {
    let somme = 0;
    const loupe = [], der = vue.der, deplie = e.deplie * (1 - vue.chute), pasH = HAUT / Math.max(n, 12), sommet = (pasH * n) / 2;
    for (let i = 0; i < n; i++) { const p = Math.max(poids[i], sel[i] * 0.13); loupe[i] = p; somme += p; }
    const portee = Math.max(0.12, Math.sqrt(NOYAU * NOYAU + (PLEINE * PLEINE - NOYAU * NOYAU) * e.taille) - NOYAU), long = LONG / Math.max(...barres, 1);
    let r = NOYAU, nb = 0;
    for (let i = 0; i < n; i++) {
      const part = borne(e.fait - i, 0, 1); if (part <= 0) break;
      const r2 = r + (loupe[i] / somme) * portee * part;
      const marcheH = n > 1 ? ((n - 1 - i) / (n - 1)) * 1.7 : 0, vague = e.onde < 0 ? 0 : 0.7 * Math.exp(-(((i / n - e.onde) * 7) ** 2));
      const h = BANDE + deplie * marcheH + Math.max(vague, sel[i] * 0.2) + (i === survol ? 0.09 + der * 0.3 : 0) + (parole && i === choisi ? 0.05 * Math.sin(avant / 90) : 0);
      aForme.setXYZ(i, r, r2, h); aBarre.setXYZ(i, barres[i] * long * part, sommet - (i + 0.5) * pasH, pasH * (0.76 + sel[i] * 0.55 + (i === survol ? 0.2 : 0)));
      const lum = der > 0.5 && n > 1 ? 1 - 0.45 * (der - 0.5) * 2 * (1 - sel[i]) * (i === survol ? 0 : 1) : 1;
      aTeinte.setXYZ(i, teintes[i * 3] * lum, teintes[i * 3 + 1] * lum, teintes[i * 3 + 2] * lum);
      rayons[i * 2] = r; rayons[i * 2 + 1] = r2; r = r2; nb++;
    }
    anneaux.instanceCount = nb; aForme.needsUpdate = aBarre.needsUpdate = aTeinte.needsUpdate = true; uDer.value = der; e.r = r;
  }

  function poserBras(k) {
    const i = borne(choisi, 0, Math.max(0, anneaux.instanceCount - 1)), vide = !anneaux.instanceCount;
    const r = vide ? NOYAU + 0.05 : (rayons[i * 2] + rayons[i * 2 + 1]) / 2, y = SOCLE + (vide ? BANDE : aForme.getZ(i)) + 0.24;
    e.bras += (r - e.bras) * k; e.brasY = (e.brasY ?? y) + (y - (e.brasY ?? y)) * k;
    const dy = e.brasY - PIVOT.y, l = Math.sqrt(BRAS * BRAS - dy * dy), dx = CENTRE.x - PIVOT.x, dz = CENTRE.y - PIVOT.z, d = Math.hypot(dx, dz);
    const a = Math.atan2(dz, dx) - Math.acos(borne((d * d + l * l - e.bras * e.bras) / (2 * d * l), -1, 1));
    bras.rotation.set(0, -a, Math.asin(dy / BRAS));
    return Math.abs(r - e.bras) + Math.abs(y - e.brasY) > 0.002;
  }

  function dessinerLivre(l) {
    face.map?.dispose(); face.map = texture(couverture(l)); face.needsUpdate = true;
    dos.color.set(l.fond || "#7A3B1D"); lutrin.visible = !!l.gravures;
  }
  function ecrireRuban(texte) { // le vrai début du chapitre en cours
    xTexte.fillStyle = "#fffaf0"; xTexte.fillRect(0, 0, 1024, 166); xTexte.fillStyle = "#2a1509"; xTexte.font = "35px Georgia, serif";
    const mots = texte.split(" "); let m = 0;
    for (let r = 0; r < 4; r++) { let t = ""; while (xTexte.measureText(t + mots[m % mots.length]).width < 1000 && t.length < 90) t += `${mots[m++ % mots.length]} `; xTexte.fillText(t, 8, 38 + r * 38); }
    tTexte.needsUpdate = true;
  }

  /* ---- Cadrage : chaque vue tient dans sa zone de l'écran, et le défilement passe de l'une à l'autre ---- */
  const TAN = Math.tan((FOCALE * PI) / 360), clefs = [...Object.keys(VUES[0]), "d", "cx", "cy"].filter((c) => c !== "l" && c !== "h");
  let vues = VUES.map((v) => ({ ...v, d: 20, cx: 0.5, cy: 0.5 }));
  function cadrer() {
    const { clientWidth: l, clientHeight: h } = hote;
    if (!l || !h) return;
    camera.aspect = l / h;
    vues = VUES.map((v, i) => {
      const { x0, x1, y0, y1 } = cadres[i] || { x0: 0, x1: 1, y0: 0, y1: 1 };
      return { ...v, d: Math.max(v.h / (2 * TAN * (y1 - y0)), v.l / (2 * TAN * camera.aspect * (x1 - x0))), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
    });
    rendu.setSize(l, h, false); rab = 2; demander();
  }
  const doux = (t) => t * t * (3 - 2 * t);
  function placerCamera() {
    const i = borne(Math.floor(e.p), 0, vues.length - 1), a = vues[i], b = vues[Math.min(vues.length - 1, i + 1)], t = doux(e.p - i);
    for (const c of clefs) vue[c] = a[c] + (b[c] - a[c]) * t;
    // le déroulement attend que la bobine soit vue de face ; la chute précède
    vue.chute = doux(borne((e.p - 3.05) / 0.75, 0, 1));
    const libre = 1 - vue.chute, site = borne(vue.site - e.regY * 0.12 * (0.35 + 0.65 * libre), 0.12, 1.568), az = vue.az + e.regX * 0.22 * libre;
    camera.position.set(vue.x + Math.sin(az) * Math.cos(site) * vue.d, vue.y + Math.sin(site) * vue.d, vue.z + Math.cos(az) * Math.cos(site) * vue.d);
    camera.lookAt(vue.x, vue.y, vue.z);
    camera.far = vue.d + 60; camera.near = Math.max(0.3, vue.d - 14);
    const l = hote.clientWidth, h = hote.clientHeight; camera.setViewOffset(l, h, (0.5 - vue.cx) * l, (0.5 - vue.cy) * h, l, h);
  }

  function tournerPage(k) { // la gravure du chapitre arrive comme une page
    const map = reserve.get(gravureVoulue);
    if (map instanceof THREE.Texture && feuille.material.map !== map) {
      if (feuille.material.map) { fondG.material.map = feuille.material.map; fondG.material.needsUpdate = true; }
      feuille.material.map = map; feuille.material.needsUpdate = true; tourne = reduit ? 1 : 0; charniere.visible = true;
    }
    if (tourne < 1) tourne = Math.min(1, tourne + k * 0.45);
    charniere.rotation.z = (1 - doux(tourne)) * PI * 0.92;
    return tourne < 1;
  }

  function dessiner(t) {
    image = 0;
    const dt = Math.min(0.05, (t - avant) / 1000 || 0.016), k = reduit ? 1 : 1 - Math.exp(-dt * 8);
    avant = t;
    let bouge = false;
    const vers = (cle, val, kk = k) => { const ecart = val - e[cle]; if (Math.abs(ecart) < 0.0006) e[cle] = val; else { e[cle] += ecart * kk; bouge = true; } };
    if (elan) { // la bobine continue sur sa lancée
      const pas = elan * dt; but.angle += pas; e.angle += pas; surTour(pas);
      elan *= Math.exp(-dt * 2.2); if (Math.abs(elan) < 0.5) { elan = 0; surLacher(); } bouge = true;
    }
    if (marche || parole) { const w = reduit ? 0 : marche ? 2.2 + allure * 4 : 1.3; but.angle += w * dt; e.angle += w * dt; e.defile += w * dt * 0.8; bouge = true; }
    vers("p", but.p, reduit ? 1 : k * 1.3);
    placerCamera();
    vers("angle", but.angle); vers("taille", but.taille); vers("deplie", deploye ? 1 : 0, reduit ? 1 : k * 0.55);
    vers("regX", but.regX, k * 0.5); vers("regY", but.regY, k * 0.5); vers("bouton", but.bouton); vers("lueur", marche || parole ? 1 : 0);
    vers("bandes", marche || (e.fait > 0 && e.fait < n) || (e.p > 0.5 && e.p < 2.6) ? 0 : 1, reduit ? 1 : k * 0.35);
    for (let i = 0; i < n; i++) { const b = i === choisi ? 1 : 0, ec = b - sel[i]; if (Math.abs(ec) < 0.002) sel[i] = b; else { sel[i] += ec * k; bouge = true; } }
    if (e.onde >= 0 || e.onde < -0.01 && e.onde !== -1) { e.onde += dt * 0.9; if (e.onde > 1.5) e.onde = -1; bouge = true; }
    // Livre : sort par le haut, puis tombe et rebondit dans la fente
    if (suivant && (reduit || e.livreY > 5)) { dessinerLivre(suivant); suivant = null; vLivre = 0; e.livreY = reduit ? 0 : 5.5; }
    if (suivant) { e.livreY += dt * 14; bouge = true; }
    else if (reduit) e.livreY = -but.enfonce;
    else if (e.livreY > -but.enfonce + 0.001 || vLivre > 0) {
      vLivre -= dt * 34; e.livreY += vLivre * dt; bouge = true;
      if (e.livreY <= -but.enfonce) { e.livreY = -but.enfonce; vLivre = vLivre < -2.5 ? -vLivre * 0.28 : 0; }
    } else vers("livreY", -but.enfonce);

    // Éclaté : chaque étage se soulève ; ensuite tout tombe sauf la bobine
    const c = vue.chute, etage = vue.ecl * (1 - c), bas = -c * c * 34, garde = c < 0.985;
    corps.position.y = bas; interieur.position.y = etage * 1.35 + bas * 0.92; dessus.position.y = etage * 3.1 + bas * 0.84; axe.position.y = etage * 4.4 + bas * 0.76; axeB.position.y = etage * 5.9;
    corps.visible = interieur.visible = dessus.visible = axe.visible = livre.visible = garde; interieur.visible = garde && vue.ecl > 0.01;
    sol.material.opacity = opaciteSol * (1 - c) * (1 - vue.ecl * 0.35); sol.position.y = -1.32 + bas;
    coupeSol[0].constant = -(0.07 + dessus.position.y);
    livre.position.y = 0.07 + LIVRE.h / 2 + dessus.position.y + e.livreY * (1 - vue.sort) * (1 - vue.ecl) + vue.sort * 0.4 - etage * 0.5;
    capot.rotation.x = -vue.tete * 1.15;
    lueur.emissiveIntensity = 0.5 + vue.tete * 0.7 + e.lueur * 0.5;

    calculerAnneaux();
    if (tournerPage(k)) bouge = true;
    let reste = e.angle % (2 * PI); if (reste > PI) reste -= 2 * PI; if (reste < -PI) reste += 2 * PI;
    axe.rotation.y = e.angle; axeB.rotation.y = reste * (1 - doux(borne((e.p - 4) * 3, 0, 1)));
    if (poserBras(k)) bouge = true;
    bouton.rotation.y = -e.bouton * 2.3;
    voyant.material.emissiveIntensity = e.lueur * 1.6;
    aiguilles.forEach((a, i) => { const v = e.lueur * (0.62 + 0.24 * Math.sin(t / (71 + i * 9)) + 0.14 * Math.sin(t / 37 + i)); a.rotation.z = 0.72 - v * 1.25; });
    const cache = Math.max(e.bandes, borne(vue.ecl * 3, 0, 1)), p1 = borne(e.bandes * 2, 0, 1), p2 = borne(cache * 2 - 1, 0, 1);
    papier.m.visible = p1 < 0.99 && garde; son.m.visible = p2 < 0.99 && anneaux.instanceCount > 0 && vue.ecl < 0.35;
    if (papier.m.visible) papier.poserPoints(avantTete, e.defile, p1);
    if (son.m.visible) { son.m.material.color.set(COULEURS[Math.max(0, anneaux.instanceCount - 1) % COULEURS.length]); son.poserPoints(apresTete(e.r), e.defile, p2); }
    for (const f of fiches) {
      if (f.vol !== f.but) { f.vol = reduit ? f.but : Math.min(f.but, f.vol + dt * 1.6); if (f.vol < 1) bouge = true; }
      const v = 1 - (1 - Math.max(0, f.vol)) ** 2;
      f.m.visible = f.actif && f.vol > 0;
      f.m.position.set(LIVRE.x + (f.base.x - LIVRE.x) * v, f.base.y + Math.sin(v * PI) * 1.5, LIVRE.z + 0.4 + (f.base.z - LIVRE.z - 0.4) * v);
      f.m.rotation.set((1 - v) * 2.4, f.ry + (1 - v) * 1.4, 0);
    }
    rendu.render(monde, camera);
    if (bouge || rab-- > 0) demander();
  }
  const demander = () => { if (!image && visible && !document.hidden) image = requestAnimationFrame(dessiner); };

  /* ---- Souris et doigt ---- */
  const rayon = new THREE.Raycaster(), point = new THREE.Vector2(), touche = new THREE.Vector3(), plan = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function viser(ev) {
    const r = el.getBoundingClientRect();
    point.set(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2);
    rayon.setFromCamera(point, camera);
    if (vue.der > 0.85) { // tableau des repères
      plan.constant = -(SOCLE + 0.2); if (!rayon.ray.intersectPlane(plan, touche)) return {};
      const pas = HAUT / Math.max(n, 12), i = Math.floor(((pas * n) / 2 + touche.z - CENTRE.y) / pas);
      return i >= 0 && i < anneaux.instanceCount && Math.abs(touche.x - CENTRE.x) < LONG / 2 + 0.4 ? { quoi: "barre", i } : {};
    }
    if (vue.der > 0.02) return {};
    if (vue.chute < 0.5) {
      if (rayon.intersectObject(bouton, true).length) return { quoi: "bouton" };
      if (rayon.intersectObject(livre).some((i) => i.point.y > dessus.position.y)) return { quoi: "livre" };
    }
    plan.constant = -(SOCLE + BANDE + axeB.position.y);
    if (!rayon.ray.intersectPlane(plan, touche)) return {};
    const x = touche.x - CENTRE.x, z = touche.z - CENTRE.y, d = Math.hypot(x, z);
    if (d > PLATEAU) return {};
    let i = -1; for (let j = 0; j < anneaux.instanceCount; j++) if (d >= rayons[j * 2] && d < rayons[j * 2 + 1]) i = j;
    return { quoi: "bobine", angle: Math.atan2(-z, x), i };
  }
  let prise = null;
  el.addEventListener("pointerdown", (ev) => {
    if (ev.button) return;
    const v = viser(ev); if (!v.quoi) return;
    prise = { ...v, x: ev.clientX, y: ev.clientY, t: ev.timeStamp, chemin: 0, vitesse: 0, v0: but.bouton }; elan = 0;
    if (v.quoi !== "livre") el.setPointerCapture(ev.pointerId);
    el.style.cursor = v.quoi === "bobine" ? "grabbing" : "";
  });
  el.addEventListener("pointermove", (ev) => {
    const r = el.getBoundingClientRect();
    if (!prise) {
      if (ev.pointerType === "touch") return;
      const v = viser(ev); survol = v.i ?? -1;
      el.style.cursor = { bouton: "ew-resize", livre: "pointer", bobine: "grab", barre: "pointer" }[v.quoi] || "";
      if (!reduit) { but.regX = ((ev.clientX - r.left) / r.width) * 2 - 1; but.regY = ((ev.clientY - r.top) / r.height) * 2 - 1; }
      return demander();
    }
    prise.chemin += Math.abs(ev.clientX - prise.x) + Math.abs(ev.clientY - prise.y);
    if (prise.quoi === "bouton") { surVitesse(borne(prise.v0 + (ev.clientX - prise.x - (ev.clientY - prise.y)) / 110, -1, 1)); prise.chemin = 99; }
    if (prise.quoi === "barre") { const v = viser(ev); if (v.quoi === "barre" && v.i !== prise.i) { prise.i = v.i; surChoix(v.i); } }
    if (prise.quoi === "bobine") {
      const v = viser(ev); prise.x = ev.clientX; prise.y = ev.clientY; if (v.angle === undefined) return;
      let d = v.angle - prise.angle; if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI;
      const dt = Math.max(1, ev.timeStamp - prise.t) / 1000; prise.angle = v.angle; prise.t = ev.timeStamp; prise.vitesse += (borne(d / dt, -14, 14) - prise.vitesse) * 0.35;
      if (prise.chemin > 5) { but.angle += d; e.angle += d; surTour(d); }
      demander();
    }
  });
  const lacher = (ev) => {
    if (!prise) return;
    const p = prise; prise = null; el.style.cursor = "";
    if (ev.type === "pointercancel") return;
    if (p.quoi === "barre") return surChoix(p.i);
    if (p.chemin <= 5) { if (p.quoi === "livre") surLivre(); if (p.quoi === "bobine" && p.i >= 0) surChoix(p.i); }
    else if (p.quoi === "bobine" && !reduit && ev.timeStamp - p.t < 80 && Math.abs(p.vitesse) > 1.5) { elan = p.vitesse; demander(); }
    else if (p.quoi === "bobine") surLacher();
  };
  el.addEventListener("pointerup", lacher); el.addEventListener("pointercancel", lacher);
  el.addEventListener("pointerleave", () => { if (prise) return; survol = -1; but.regX = but.regY = 0; demander(); });

  new IntersectionObserver(([x]) => { visible = x.isIntersecting; demander(); }).observe(hote);
  document.addEventListener("visibilitychange", demander);

  const teinte = new THREE.Color();
  const scene = {
    cadrer(zones) { cadres = zones; cadrer(); },
    recit(p, vite) { but.p = p; if (vite) e.p = p; demander(); }, // position dans le récit : 0 la machine, 5 les repères
    livre(l, longueurs) {
      n = Math.min(MAX, longueurs.length); barres = longueurs.slice(0, n);
      const s = longueurs.reduce((a, b) => a + b, 0); poids = barres.map((x) => x / s);
      sel = Array(n).fill(0); suivant = l; choisi = 0; e.fait = 0; e.onde = -1; but.enfonce = 0;
      for (let i = 0; i < n; i++) { teinte.set(COULEURS[i % COULEURS.length]); teintes.set([teinte.r, teinte.g, teinte.b], i * 3); }
      fiches.forEach((f, i) => {
        const g = l.ignores[i]; f.actif = !!g && !l.gravures; f.vol = f.but = -0.01; if (!g) return;
        const { x } = f;
        x.fillStyle = "#fffaf0"; x.fillRect(0, 0, 420, 260); x.fillStyle = "#2a1509"; x.textAlign = "left";
        ajuste(x, g.nom, 44, 372, "600"); x.fillText(g.nom, 24, 66);
        x.font = `36px ${TITRE}`; x.fillText(`${g.longueur} caractère${g.longueur > 1 ? "s" : ""}`, 24, 122);
        x.fillStyle = "#b5351b"; x.font = `600 46px ${TITRE}`; x.fillText("Pas lu", 24, 208); f.t.needsUpdate = true;
      });
      demander();
    },
    texte: ecrireRuban,
    gravure(adresse) { // chargée à la demande, gardée ensuite
      gravureVoulue = adresse;
      if (!reserve.has(adresse)) { reserve.set(adresse, "attente"); const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; reserve.set(adresse, t); demander(); }; i.src = adresse; }
      demander();
    },
    avancer(fait, enMarche, rythme = 0) {
      const fini = e.fait < n && fait >= n;
      e.fait = fait; marche = enMarche; allure = rythme; but.enfonce = fait >= n || !n ? 0 : (fait / n) * LIVRE.h * 0.88;
      if (fait > 0) fiches.forEach((f, i) => { if (f.actif && f.but < 1) { f.but = 1; f.vol = -0.25 * i; } });
      if (fini && !reduit && but.p < 0.5) e.onde = -0.35;
      demander();
    },
    duree(part) { but.taille = part; demander(); },
    vitesse(v) { but.bouton = v; demander(); },
    choisir(i, geste) { if (!geste) but.angle += borne(i - choisi, -4, 4) * 0.42; choisi = i; demander(); },
    deployer(b) { deploye = b; demander(); },
    parler(b) { parole = b; demander(); },
    voix(nom) { xVoix.clearRect(0, 0, 448, 128); xVoix.fillStyle = "#fff1d6"; xVoix.textBaseline = "middle"; ajuste(xVoix, nom, 86, 420, "700"); xVoix.fillText(nom, 14, 68); tVoix.needsUpdate = true; demander(); },
    ecran({ gauche, droite, fait, total }) {
      const cle = [gauche, droite, Math.round(fait * 20), total].join("|"); if (cle === ecranDit) return; ecranDit = cle;
      const x = xEcran; x.fillStyle = "#1a0d05"; x.fillRect(0, 0, 1536, 192);
      x.textBaseline = "alphabetic"; x.font = `700 76px ${TITRE}`; x.fillStyle = "#ffb347"; x.textAlign = "right"; x.fillText(droite, 1500, 94);
      const reste = 1440 - x.measureText(droite).width; x.fillStyle = "#ffe2b0"; x.textAlign = "left"; x.fillText(coupe(x, gauche, reste), 36, 94);
      x.fillStyle = "#4a2a14"; x.fillRect(36, 130, 1464, 30);
      let g = 36; for (let i = 0; i < total && i < fait; i++) { const l = 1464 * (poids[i] ?? 1 / total); x.fillStyle = COULEURS[i % 6]; x.fillRect(g, 130, Math.max(1, l * borne(fait - i, 0, 1) - (total < 100 ? 3 : 0)), 30); g += l; }
      tEcran.needsUpdate = true; demander();
    },
    theme(s) { const p = s ? PAPIERS.sombre : PAPIERS.clair; opaciteSol = p.ombre; ciel.intensity = p.ciel; lampe.intensity = p.lampe; monde.environmentIntensity = p.reflet; demander(); },
    // Position à l'écran d'un point de la scène, pour les essais
    ou(quoi, i = 0) { const v = { bobine: [CENTRE.x + 1.2, SOCLE + BANDE, 0], centre: [CENTRE.x, SOCLE + BANDE, 0], livre: [LIVRE.x, livre.position.y + LIVRE.h / 2 - 0.3, LIVRE.z + 0.3], bouton: [4.5, 0.36, 2.5], barre: [CENTRE.x - LONG / 2 + 0.3, SOCLE + 0.2, -aBarre.getY(i)] }[quoi], p = new THREE.Vector3(...v).project(camera), r = el.getBoundingClientRect(); return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }; },
    pret: () => Math.abs(e.p - but.p) < 0.002 && tourne >= 1,
  };
  hote.append(el); rab = 3; demander();
  return scene;
}
