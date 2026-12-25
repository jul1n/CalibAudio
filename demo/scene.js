// La machine en 3D : le livre descend dans la fente, son texte passe devant la tête de lecture,
// et chaque chapitre devient un anneau de la bobine. L'image n'est recalculée que si une chose bouge.
import * as THREE from "./vendor/three.module.min.js";

const TITRE = 'Bahnschrift, "DIN Alternate", "Avenir Next Condensed", "Arial Narrow", sans-serif';
const FOCALE = 27, PI = Math.PI;
const CENTRE = new THREE.Vector2(1.6, 0), NOYAU = 0.62, PLEINE = 2.62, PLATEAU = 2.75, SOCLE = 0.16, BANDE = 0.42;
const PIVOT = new THREE.Vector3(4.55, 0.98, -2.35), BRAS = 3.4;
const LIVRE = { x: -2.75, z: -1.75, l: 1.95, h: 2.75, e: 0.55 };
const MAX = 400;
export const COULEURS = ["#2E8FE6", "#F4B52E", "#E9573B", "#F7EBD2", "#6FC3B2", "#23598F"];
const PAPIERS = {
  clair: { ombre: 0.24, ciel: 1.1, lampe: 1.95, reflet: 0.5 },
  sombre: { ombre: 0.5, ciel: 0.7, lampe: 1.8, reflet: 0.35 },
};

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

function couverture({ titre, auteur, fond = "#23598F", encre = "#FFF6E3" }) {
  const [c, x] = toile(426, 600);
  x.fillStyle = fond; x.fillRect(0, 0, 426, 600);
  x.strokeStyle = x.fillStyle = encre; x.lineWidth = 4; x.textAlign = "center";
  x.strokeRect(22, 22, 382, 556);
  x.font = `600 50px ${TITRE}`;
  const l = lignes(x, titre, 340).slice(0, 5);
  l.forEach((t, i) => x.fillText(coupe(x, t, 350), 213, 100 + i * 56));
  x.font = `28px ${TITRE}`; x.fillText(coupe(x, auteur || "", 340), 213, 112 + l.length * 56);
  for (let i = 0; i < 27; i++) { const h = 14 + 62 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * 0.37 + 0.4)); x.fillRect(58 + i * 11.6, 490 - h / 2, 5, h); }
  return c;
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

  /* ---- Corps de la machine ---- */
  const mat = (color, roughness = 0.5, metalness = 0, plus) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...plus });
  const creme = mat("#f3e7cf", 0.55), nuit = mat("#17395c", 0.45), metal = mat("#eef2f5", 0.28, 0.55), orange = mat("#e9573b", 0.45), noir = mat("#0c1c2d", 0.8);
  const poser = (g, m, x = 0, y = 0, z = 0, parent = monde) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const cyl = (r, h, n = 48, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n).translate(0, h / 2, 0);
  const sol = poser(new THREE.PlaneGeometry(60, 60).rotateX(-PI / 2), new THREE.ShadowMaterial({ color: "#0b2542" }), 0, -1.2, 0); sol.castShadow = false;
  poser(plaque(10.2, 6.4, 1, 0.55, 0.09), creme, 0.1);
  for (const x of [-4, 4.2]) for (const z of [-2.3, 2.3]) poser(cyl(0.3, 0.2), noir, x, -1.2, z);
  poser(plaque(LIVRE.l + 0.42, LIVRE.e + 0.36, 0.07, 0.12, 0.02), nuit, LIVRE.x, 0.06, LIVRE.z);
  poser(plaque(LIVRE.l + 0.14, LIVRE.e + 0.1, 0.02, 0.03, 0.005), noir, LIVRE.x, 0.068, LIVRE.z);
  poser(plaque(0.42, 0.62, 0.62, 0.08, 0.03), nuit, -4.1, 0.62, -0.2);               // sortie du texte
  poser(cyl(0.38, 0.56), metal, -3.7, 0, 1.95); poser(cyl(0.12, 0.66), nuit, -3.7, 0, 1.95);
  poser(cyl(0.24, 0.56), metal, -0.95, 0, 2.11); poser(cyl(0.08, 0.66), nuit, -0.95, 0, 2.11);
  poser(plaque(1.75, 0.62, 0.72, 0.1, 0.03), nuit, -2.4, 0.72, 2.0);                 // tête : la voix
  const voyant = poser(new THREE.SphereGeometry(0.085, 20, 14), mat("#e9573b", 0.4, 0, { emissive: "#ff5a30", emissiveIntensity: 0 }), -1.72, 0.76, 1.86); voyant.castShadow = false;
  const [cVoix, xVoix] = toile(448, 128), tVoix = texture(cVoix);
  const plaqueVoix = poser(new THREE.PlaneGeometry(1.2, 0.343).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: tVoix, transparent: true }), -2.56, 0.726, 2.0); plaqueVoix.castShadow = plaqueVoix.receiveShadow = false;

  /* ---- Façade : écran et grille ---- */
  const [cEcran, xEcran] = toile(1536, 176), tEcran = texture(cEcran);
  const facade = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 0.699), new THREE.MeshBasicMaterial({ map: tEcran })); facade.position.set(1.6, -0.5, 3.306); monde.add(facade);
  {
    const trous = new THREE.InstancedMesh(new THREE.CircleGeometry(0.043, 12), new THREE.MeshBasicMaterial({ color: "#5b513f" }), 90), m = new THREE.Matrix4();
    for (let i = 0; i < 90; i++) trous.setMatrixAt(i, m.makeTranslation(-4.5 + (i % 18) * 0.15, -0.22 - Math.floor(i / 18) * 0.14, 3.303));
    monde.add(trous);
  }

  /* ---- Plateau et bobine ---- */
  const axe = new THREE.Group(); axe.position.set(CENTRE.x, 0, CENTRE.y); monde.add(axe);
  poser(cyl(PLATEAU, SOCLE, 128, PLATEAU - 0.05), nuit, 0, 0, 0, axe);
  { // points de stroboscope : ils rendent la rotation visible
    const n = 72, points = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 10).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: "#f3e7cf" }), n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) points.setMatrixAt(i, m.makeTranslation(Math.cos((i / n) * 2 * PI) * (PLATEAU - 0.15), SOCLE + 0.004, Math.sin((i / n) * 2 * PI) * (PLATEAU - 0.15)));
    axe.add(points);
  }
  poser(cyl(NOYAU - 0.02, 0.5), metal, 0, SOCLE, 0, axe); poser(cyl(0.16, 0.26), orange, 0, SOCLE + 0.5, 0, axe);
  for (let i = 0; i < 3; i++) poser(new THREE.BoxGeometry(0.3, 0.03, 0.09).translate(0.36, 0, 0), noir, 0, SOCLE + 0.505, 0, axe).rotation.y = (i * 2 * PI) / 3;

  // Un seul objet pour tous les anneaux : un anneau unité, étiré chapitre par chapitre dans la carte graphique.
  const anneaux = new THREE.InstancedBufferGeometry();
  {
    const p = [], n = [], b = [], idx = [], T = 144;
    const face = (r0, y0, r1, y1, normale) => {
      const d = p.length / 3;
      for (let i = 0; i <= T; i++) { const a = (i / T) * 2 * PI, c = Math.cos(a), s = Math.sin(a); for (const [r, y] of [[r0, y0], [r1, y1]]) { p.push(c, y, s); b.push(r); n.push(...normale(c, s)); } }
      for (let i = 0; i < T; i++) { const k = d + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    };
    face(1, 1, 0, 1, () => [0, 1, 0]); face(1, 0, 1, 1, (c, s) => [c, 0, s]); face(0, 1, 0, 0, (c, s) => [-c, 0, -s]);
    anneaux.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); anneaux.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    anneaux.setAttribute("bord", new THREE.Float32BufferAttribute(b, 1)); anneaux.setIndex(idx);
  }
  const aForme = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage), aTeinte = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  anneaux.setAttribute("aForme", aForme); anneaux.setAttribute("aTeinte", aTeinte); anneaux.instanceCount = 0;
  const etirer = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aForme; attribute vec3 aTeinte; attribute float bord; varying vec3 vTeinte; varying vec4 vOnde;")
      .replace("#include <begin_vertex>", `float ray = mix(aForme.x, aForme.y, bord);
        vec3 transformed = vec3(position.x * ray, position.y * aForme.z, position.z * ray);
        vTeinte = aTeinte; vOnde = vec4(position.x, position.z, bord, normal.y);`);
  };
  const matAnneaux = mat("#ffffff", 0.5);
  matAnneaux.onBeforeCompile = (s) => {
    etirer(s);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTeinte; varying vec4 vOnde;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb = vTeinte;
        if (vOnde.w > .5) { // l'onde de la voix, gravée tout autour de l'anneau
          float pas = atan(vOnde.y, vOnde.x) * 28.6479, k = floor(pas), graine = dot(vTeinte, vec3(13., 7., 3.));
          float haut = .12 + .72 * abs(sin(k * .61 + graine) * sin(k * .173 + graine * 2.)), u = abs(vOnde.z - .5) * 2.;
          float w = fwidth(vOnde.z) * 2. + .001, v = abs(fract(pas) - .5);
          float trait = (1. - smoothstep(haut - w, haut + w, u)) * (1. - smoothstep(.26, .34, v));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .045, .11), trait * .62);
          diffuseColor.rgb *= 1. - .5 * smoothstep(1. - min(w * 1.5, .5), 1., u);
        }`);
  };
  const matOmbre = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  matOmbre.onBeforeCompile = (s) => { etirer(s); s.vertexShader = s.vertexShader.replace("vOnde = vec4(position.x, position.z, bord, normal.y);", "vOnde = vec4(0.);"); };
  const bobine = poser(anneaux, matAnneaux, 0, SOCLE, 0, axe); bobine.frustumCulled = false; bobine.customDepthMaterial = matOmbre;

  /* ---- Bras de lecture ---- */
  poser(cyl(0.42, 0.3), nuit, PIVOT.x, 0, PIVOT.z); poser(cyl(0.2, PIVOT.y + 0.1), metal, PIVOT.x, 0, PIVOT.z);
  const bras = new THREE.Group(); bras.position.copy(PIVOT); bras.rotation.order = "YXZ"; monde.add(bras);
  poser(new THREE.CylinderGeometry(0.055, 0.055, BRAS + 0.5, 20).rotateZ(PI / 2).translate(BRAS / 2 - 0.3, 0, 0), metal, 0, 0, 0, bras);
  poser(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 32).rotateZ(PI / 2), nuit, -0.5, 0, 0, bras);
  poser(plaque(0.5, 0.26, 0.2, 0.05, 0.03), orange, BRAS, 0.1, 0, bras);
  poser(new THREE.ConeGeometry(0.05, 0.16, 16).rotateX(PI), metal, BRAS, -0.16, 0, bras);

  /* ---- Bouton de vitesse ---- */
  const bouton = new THREE.Group(); bouton.position.set(4.5, 0, 2.5); monde.add(bouton);
  poser(cyl(0.4, 0.36, 48, 0.36), metal, 0, 0, 0, bouton); poser(new THREE.BoxGeometry(0.07, 0.03, 0.3), orange, 0, 0.365, -0.17, bouton);
  {
    const [c, x] = toile(256, 256); x.translate(128, 128); x.fillStyle = "#17395c";
    for (let i = 0; i <= 10; i++) { x.save(); x.rotate(((i - 5) / 5) * 2.3); x.fillRect(-3, -122, 6, i % 5 ? 14 : 26); x.restore(); }
    const m = poser(new THREE.PlaneGeometry(1.28, 1.28).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: texture(c), transparent: true }), 4.5, 0.006, 2.5); m.castShadow = m.receiveShadow = false;
  }

  /* ---- Livre ---- */
  const coupeSol = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.07)];
  const pages = mat("#fbf4e2", 0.9, 0, { clippingPlanes: coupeSol, clipShadows: true }), dos = pages.clone(), face = pages.clone();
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
  xSon.fillStyle = "#fff"; xSon.fillRect(0, 0, 1024, 166); xSon.fillStyle = "#1a3350";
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
  let n = 0, poids = [], cible = null, choisi = 0, sel = [], survol = -1, visible = true, image = 0, avant = 0, deploye = false, parole = false, sombre = false, ecranDit = "", rab = 0;
  const e = { fait: 0, taille: 0.5, deplie: 0, angle: 0, livreY: 6, bandes: 1, r: NOYAU, onde: -1, regX: 0, regY: 0, defile: 0, bouton: 0, recul: 0, lueur: 0, bras: 2 };
  const but = { taille: 0.5, angle: 0, regX: 0, regY: 0, bouton: 0, recul: 0, enfonce: 0 };
  let marche = false, allure = 0, elan = 0, suivant = null, vLivre = 0;
  const rayons = new Float32Array(MAX * 2);

  function calculerAnneaux() {
    let somme = 0;
    const loupe = [];
    for (let i = 0; i < n; i++) { const p = Math.max(poids[i], sel[i] * 0.13); loupe[i] = p; somme += p; }
    const portee = Math.max(0.12, Math.sqrt(NOYAU * NOYAU + (PLEINE * PLEINE - NOYAU * NOYAU) * e.taille) - NOYAU);
    let r = NOYAU, nb = 0;
    for (let i = 0; i < n; i++) {
      const part = borne(e.fait - i, 0, 1); if (part <= 0) break;
      const r2 = r + (loupe[i] / somme) * portee * part;
      const marcheH = n > 1 ? ((n - 1 - i) / (n - 1)) * 1.7 : 0, vague = e.onde < 0 ? 0 : 0.7 * Math.exp(-(((i / n - e.onde) * 7) ** 2));
      const h = BANDE + e.deplie * marcheH + Math.max(vague, sel[i] * 0.2) + (i === survol ? 0.09 : 0) + (parole && i === choisi ? 0.05 * Math.sin(avant / 90) : 0);
      aForme.setXYZ(i, r, r2, h); rayons[i * 2] = r; rayons[i * 2 + 1] = r2; r = r2; nb++;
    }
    anneaux.instanceCount = nb; aForme.needsUpdate = true; e.r = r;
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
    dos.color.set(l.fond || "#23598F");
    xTexte.fillStyle = "#fffaf0"; xTexte.fillRect(0, 0, 1024, 166); xTexte.fillStyle = "#17395c"; xTexte.font = "35px Georgia, serif";
    const mots = l.texte.split(" "); let m = 0;
    for (let r = 0; r < 4; r++) { let t = ""; while (x2(t + mots[m % mots.length]) < 1000) t += `${mots[m++ % mots.length]} `; xTexte.fillText(t, 8, 38 + r * 38); }
    tTexte.needsUpdate = true;
  }
  const x2 = (t) => xTexte.measureText(t).width;

  function cadrer() {
    const { clientWidth: l, clientHeight: h } = hote;
    if (!l || !h) return;
    camera.aspect = l / h; camera.updateProjectionMatrix();
    const pts = [[-5, 0, 3.3], [5.2, 0, 3.3], [-5, 0, -3.1], [5.2, 0, -3.1], [-5, -1.2, 3.3], [5.2, -1.2, 3.3], [-3.7, 3.05, -2.05], [5, 1.2, -2.3]].map((p) => new THREE.Vector3(...p));
    const centre = new THREE.Vector3(0, 0, 0.3), v = new THREE.Vector3(), droite = new THREE.Vector3(), haut = new THREE.Vector3();
    let d = 20;
    for (let k = 0; k < 12; k++) {
      camera.position.copy(direction(0, 0, 0)).multiplyScalar(d).add(centre); camera.lookAt(centre); camera.updateMatrixWorld();
      let a = 9, b = -9, c = 9, f = -9;
      for (const p of pts) { v.copy(p).project(camera); a = Math.min(a, v.x); b = Math.max(b, v.x); c = Math.min(c, v.y); f = Math.max(f, v.y); }
      const t = d * Math.tan((FOCALE * PI) / 360);
      droite.setFromMatrixColumn(camera.matrixWorld, 0); haut.setFromMatrixColumn(camera.matrixWorld, 1);
      centre.addScaledVector(droite, ((a + b) / 2) * t * camera.aspect).addScaledVector(haut, ((c + f) / 2) * t);
      d *= Math.max((b - a) / 1.93, (f - c) / 1.9);
    }
    cible = { d, centre };
    rendu.setSize(l, h, false); demander();
  }
  const dir = new THREE.Vector3();
  function direction(rx, ry, recul) {
    const site = borne(0.86 - ry * 0.12 + recul * 0.5, 0.3, 1.45), az = -0.1 + rx * 0.2;
    return dir.set(Math.sin(az) * Math.cos(site), Math.sin(site), Math.cos(az) * Math.cos(site));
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
    vers("angle", but.angle); vers("taille", but.taille); vers("deplie", deploye ? 1 : 0, reduit ? 1 : k * 0.55);
    vers("regX", but.regX, k * 0.5); vers("regY", but.regY, k * 0.5); vers("recul", but.recul, k * 0.7); vers("bouton", but.bouton); vers("lueur", marche || parole ? 1 : 0);
    vers("bandes", marche || (e.fait > 0 && e.fait < n) ? 0 : 1, reduit ? 1 : k * 0.35);
    for (let i = 0; i < n; i++) { const b = i === choisi ? 1 : 0, ec = b - sel[i]; if (Math.abs(ec) < 0.002) sel[i] = b; else { sel[i] += ec * k; bouge = true; } }
    if (e.onde >= 0) { e.onde += dt * 0.9; if (e.onde > 1.5) e.onde = -1; bouge = true; }
    // Livre : sort par le haut, puis tombe et rebondit dans la fente
    if (suivant && (reduit || e.livreY > 5)) { dessinerLivre(suivant); suivant = null; vLivre = 0; e.livreY = reduit ? 0 : 5.5; }
    if (suivant) { e.livreY += dt * 14; bouge = true; }
    else if (reduit) e.livreY = -but.enfonce;
    else if (e.livreY > -but.enfonce + 0.001 || vLivre > 0) {
      vLivre -= dt * 34; e.livreY += vLivre * dt; bouge = true;
      if (e.livreY <= -but.enfonce) { e.livreY = -but.enfonce; vLivre = vLivre < -2.5 ? -vLivre * 0.28 : 0; }
    } else vers("livreY", -but.enfonce);
    livre.position.y = 0.07 + LIVRE.h / 2 + e.livreY;

    calculerAnneaux();
    axe.rotation.y = e.angle;
    if (poserBras(k)) bouge = true;
    bouton.rotation.y = -e.bouton * 2.3;
    voyant.material.emissiveIntensity = e.lueur * 1.6;
    const p1 = borne(e.bandes * 2, 0, 1), p2 = borne(e.bandes * 2 - 1, 0, 1);
    papier.m.visible = p1 < 0.99; son.m.visible = p2 < 0.99 && anneaux.instanceCount > 0;
    if (papier.m.visible) papier.poserPoints(avantTete, e.defile, p1);
    if (son.m.visible) { son.m.material.color.set(COULEURS[Math.max(0, anneaux.instanceCount - 1) % COULEURS.length]); son.poserPoints(apresTete(e.r), e.defile, p2); }
    for (const f of fiches) {
      if (f.vol !== f.but) { f.vol = reduit ? f.but : Math.min(f.but, f.vol + dt * 1.6); if (f.vol < 1) bouge = true; }
      const v = 1 - (1 - Math.max(0, f.vol)) ** 2;
      f.m.visible = f.actif && f.vol > 0;
      f.m.position.set(LIVRE.x + (f.base.x - LIVRE.x) * v, f.base.y + Math.sin(v * PI) * 1.5, LIVRE.z + 0.4 + (f.base.z - LIVRE.z - 0.4) * v);
      f.m.rotation.set((1 - v) * 2.4, f.ry + (1 - v) * 1.4, 0);
    }
    if (cible) {
      camera.position.copy(direction(e.regX, e.regY, e.recul)).multiplyScalar(cible.d * (1 + e.deplie * 0.03)).add(cible.centre);
      camera.lookAt(cible.centre); rendu.render(monde, camera);
    }
    if (bouge || rab-- > 0) demander();
  }
  const demander = () => { if (!image && visible && !document.hidden) image = requestAnimationFrame(dessiner); };

  /* ---- Souris et doigt ---- */
  const rayon = new THREE.Raycaster(), point = new THREE.Vector2(), touche = new THREE.Vector3(), planBobine = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(SOCLE + BANDE));
  function viser(ev) {
    const r = el.getBoundingClientRect();
    point.set(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2);
    rayon.setFromCamera(point, camera);
    if (rayon.intersectObject(bouton, true).length) return { quoi: "bouton" };
    if (rayon.intersectObject(livre).some((i) => i.point.y > 0)) return { quoi: "livre" };
    if (!rayon.ray.intersectPlane(planBobine, touche)) return {};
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
      el.style.cursor = { bouton: "ew-resize", livre: "pointer", bobine: "grab" }[v.quoi] || "";
      if (!reduit) { but.regX = ((ev.clientX - r.left) / r.width) * 2 - 1; but.regY = ((ev.clientY - r.top) / r.height) * 2 - 1; }
      return demander();
    }
    prise.chemin += Math.abs(ev.clientX - prise.x) + Math.abs(ev.clientY - prise.y);
    if (prise.quoi === "bouton") surVitesse(borne(prise.v0 + (ev.clientX - prise.x - (ev.clientY - prise.y)) / 110, -1, 1));
    if (prise.quoi === "bouton") prise.chemin = 99;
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
    if (p.chemin <= 5) { if (p.quoi === "livre") surLivre(); if (p.quoi === "bobine" && p.i >= 0) surChoix(p.i); }
    else if (p.quoi === "bobine" && !reduit && ev.timeStamp - p.t < 80 && Math.abs(p.vitesse) > 1.5) { elan = p.vitesse; demander(); }
    else if (p.quoi === "bobine") surLacher();
  };
  el.addEventListener("pointerup", lacher); el.addEventListener("pointercancel", lacher);
  el.addEventListener("pointerleave", () => { if (prise) return; survol = -1; but.regX = but.regY = 0; demander(); });

  new ResizeObserver(cadrer).observe(hote);
  new IntersectionObserver(([x]) => { visible = x.isIntersecting; demander(); }).observe(hote);
  document.addEventListener("visibilitychange", demander);
  if (!reduit) addEventListener("scroll", () => { but.recul = borne(scrollY / innerHeight, 0, 1); demander(); }, { passive: true });

  const teinte = new THREE.Color();
  const scene = {
    livre(l, longueurs) {
      n = Math.min(MAX, longueurs.length);
      const s = longueurs.reduce((a, b) => a + b, 0); poids = longueurs.slice(0, n).map((x) => x / s);
      sel = Array(n).fill(0); suivant = l; choisi = 0; e.fait = 0; e.onde = -1; but.enfonce = 0;
      for (let i = 0; i < n; i++) { teinte.set(COULEURS[i % COULEURS.length]); aTeinte.setXYZ(i, teinte.r, teinte.g, teinte.b); }
      aTeinte.needsUpdate = true;
      fiches.forEach((f, i) => {
        const g = l.ignores[i]; f.actif = !!g; f.vol = f.but = -0.01; if (!g) return;
        const { x } = f;
        x.fillStyle = "#fffaf0"; x.fillRect(0, 0, 420, 260); x.fillStyle = "#17395c"; x.textAlign = "left";
        ajuste(x, g.nom, 44, 372, "600"); x.fillText(g.nom, 24, 66);
        x.font = `36px ${TITRE}`; x.fillText(`${g.longueur} caractère${g.longueur > 1 ? "s" : ""}`, 24, 122);
        x.fillStyle = "#b5351b"; x.font = `600 46px ${TITRE}`; x.fillText("Pas lu", 24, 208); f.t.needsUpdate = true;
      });
      demander();
    },
    avancer(fait, enMarche, rythme = 0) {
      const fini = e.fait < n && fait >= n;
      e.fait = fait; marche = enMarche; allure = rythme; but.enfonce = fait >= n || !n ? 0 : (fait / n) * LIVRE.h * 0.9;
      if (fait > 0) fiches.forEach((f, i) => { if (f.actif && f.but < 1) { f.but = 1; f.vol = -0.25 * i; } });
      if (fini && !reduit) e.onde = -0.35;
      demander();
    },
    duree(part) { but.taille = part; demander(); },
    vitesse(v) { but.bouton = v; demander(); },
    choisir(i, geste) { if (!geste) but.angle += borne(i - choisi, -4, 4) * 0.42; choisi = i; demander(); },
    deployer(b) { deploye = b; demander(); },
    parler(b) { parole = b; demander(); },
    voix(nom) {
      xVoix.clearRect(0, 0, 448, 128); xVoix.fillStyle = "#fff6e3"; xVoix.textBaseline = "middle"; ajuste(xVoix, nom, 86, 420, "600"); xVoix.fillText(nom, 14, 68);
      tVoix.needsUpdate = true; demander();
    },
    ecran({ gauche, droite, fait, total }) {
      const cle = [gauche, droite, Math.round(fait * 20), total].join("|"); if (cle === ecranDit) return; ecranDit = cle;
      const x = xEcran; x.fillStyle = "#0c2239"; x.fillRect(0, 0, 1536, 176);
      x.textBaseline = "alphabetic"; x.font = `600 74px ${TITRE}`; x.fillStyle = "#ffd98a"; x.textAlign = "right"; x.fillText(droite, 1500, 88);
      const reste = 1440 - x.measureText(droite).width; x.fillStyle = "#f7ebd2"; x.textAlign = "left"; x.fillText(coupe(x, gauche, reste), 36, 88);
      x.fillStyle = "#24476b"; x.fillRect(36, 122, 1464, 26);
      let g = 36; for (let i = 0; i < total && i < fait; i++) { const l = 1464 * (poids[i] ?? 1 / total); x.fillStyle = COULEURS[i % 6 === 5 ? 0 : i % 6]; x.fillRect(g, 122, Math.max(1, l * borne(fait - i, 0, 1) - (total < 150 ? 3 : 0)), 26); g += l; }
      tEcran.needsUpdate = true; demander();
    },
    theme(s) {
      sombre = s; const p = sombre ? PAPIERS.sombre : PAPIERS.clair;
      sol.material.opacity = p.ombre; ciel.intensity = p.ciel; lampe.intensity = p.lampe; monde.environmentIntensity = p.reflet; demander();
    },
    // Position à l'écran d'un point de la scène, pour les essais
    ou(quoi) { const v = { bobine: [CENTRE.x + 1.2, SOCLE + BANDE, 0], centre: [CENTRE.x, SOCLE + BANDE, 0], livre: [LIVRE.x, livre.position.y + LIVRE.h / 2 - 0.3, LIVRE.z + 0.3], bouton: [4.5, 0.36, 2.5] }[quoi], p = new THREE.Vector3(...v).project(camera), r = el.getBoundingClientRect(); return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }; },
  };
  hote.append(el); cadrer(); rab = 3; demander();
  return scene;
}
