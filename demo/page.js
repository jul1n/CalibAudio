// Commandes de la page. La machine 3D (scene.js) se charge après ; sans elle, tout le reste fonctionne.
import { lireEpub, MINIMUM } from "./epub.js";

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const reduit = matchMedia("(prefers-reduced-motion: reduce)").matches;
const borne = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---- Thème ---- */
const racine = document.documentElement, boutonTheme = $("#theme");
const sombre = () => racine.dataset.theme === "sombre";
function direTheme() {
  boutonTheme.textContent = sombre() ? "Thème clair" : "Thème sombre";
  $("meta[name=theme-color]").content = sombre() ? "#3a1a0b" : "#e27a35"; scene?.theme(sombre()); peindre();
}
boutonTheme.addEventListener("click", () => {
  if (sombre()) delete racine.dataset.theme; else racine.dataset.theme = "sombre";
  try { localStorage.setItem("calibaudio-theme", sombre() ? "sombre" : "clair"); } catch { /* choix non retenu */ }
  direTheme();
});

/* ---- Les deux livres : textes de Wikisource, découpés et mesurés par le plugin dans Calibre (livres.json) ---- */
const LIVRES = {
  tour: { titre: "Le Tour du monde en quatre-vingts jours", auteur: "Jules Verne", page: "gravures/titre-1873.webp", fond: "#7A3B1D", gravures: true },
  fleurs: { titre: "Les Fleurs du mal", auteur: "Charles Baudelaire", page: "gravures/titre-1861.webp", fond: "#5b6330" },
};
const chargerImage = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const donnees = fetch("livres.json").then((r) => r.json()).then(async (j) => {
  for (const [cle, l] of Object.entries(LIVRES)) Object.assign(l, { ignores: [], chapitres: j[cle].map((c) => ({ titre: c.t, longueur: c.n, debut: c.d, sous: c.s, gravure: c.g && `gravures/${String(c.g).padStart(2, "0")}.webp`, legende: c.l })) });
});

/* ---- État et calculs ---- */
const RYTHME = { h: 2965 / 160.32, f: 2965 / 164.64 }; // caractères par seconde, mesurés avec edge-tts le 25 décembre 2026
const FEMMES = /Denise|Yvette|Vivienne/, DEPART = 19;
let livre = LIVRES.tour, fait = 0, choisi = 0, marche = null, scene = null, mots = "", reste = 0, debit = 48, position = 0;
livre.chapitres = [{ titre: "Page de couverture", longueur: 129, debut: "" }]; livre.ignores = [];
const taux = $("#rate"), taux2 = $("#rate2"), voix = $("#voix"), depart = $("#start"), hote = $("#machine");
const facteur = () => 1 + taux.value / 100;
const tauxTexte = () => `${taux.value >= 0 ? "+" : ""}${taux.value}%`;
const rythme = () => (FEMMES.test(voix.value) ? RYTHME.f : RYTHME.h);
const duree = (c) => c.longueur / rythme() / facteur();
const somme = (n = livre.chapitres.length) => livre.chapitres.slice(0, n).reduce((s, c) => s + duree(c), 0);
const deux = (n) => String(n).padStart(2, "0");
const heure = (s) => `${Math.floor(s / 3600)}:${deux(Math.floor(s / 60) % 60)}:${deux(Math.floor(s) % 60)}`;
const lisible = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${deux(m % 60)}` : m ? `${m} min` : `${Math.round(s)} s`; };
const poids = (s) => { const mo = (s * debit) / 8 / 1e3; return `${mo.toLocaleString("fr-FR", { maximumFractionDigits: mo < 10 ? 1 : 0 })} Mo`; };
const court = (c) => c.court || c.titre;
// Mêmes protections que le plugin : nom du MP3 (worker.py) et titre pour FFmpeg (ffmeta_escape)
const nomMp3 = (c, i) => `${String(i + 1).padStart(3, "0")}_${[...c.titre].filter((x) => /[\p{L}\p{N} _-]/u.test(x)).slice(0, 80).join("").trim() || `Chapitre_${i + 1}`}.mp3`;
const protege = (t) => t.trim().split(/\s+/).join(" ").replace(/[=;#\\]/g, "\\$&");
const annoncer = (t) => { $("#annonce").textContent = t; };

/* ---- Journal ---- */
const journal = $("#log");
function ligne(texte, classe) {
  const p = document.createElement("p"); p.textContent = texte; if (classe) p.className = classe;
  journal.append(p); journal.scrollTop = journal.scrollHeight;
}

/* ---- Affichage ---- */
const liste = $("#reperes");
function dresserListe() {
  liste.replaceChildren(...livre.chapitres.map((c, i) => {
    const li = document.createElement("li"), b = document.createElement("button"), s = document.createElement("span"), h = document.createElement("time");
    b.type = "button"; b.style.setProperty("--c", ["#E0561F", "#EFA92C", "#D9C49A", "#8A4320", "#8C9440", "#2C7F7B"][i % 6]);
    s.textContent = c.sous ? `${c.titre}, ${c.sous[0].toLowerCase()}${c.sous.slice(1)}` : c.titre; b.title = s.textContent; b.addEventListener("click", () => { if (i >= fait) { arreter(); fait = i + 1; } choisir(i); }); b.append(s, h); li.append(b); return li;
  }));
  $("#nom-livre").textContent = livre.titre;
  const g = livre.ignores, n = g.length;
  $("#compte").textContent = `${livre.chapitres.length} textes, ${livre.chapitres.reduce((s, c) => s + c.longueur, 0).toLocaleString("fr-FR")} caractères dans « ${livre.titre} ».`;
  $("#ignores").textContent = [n ? `${n} fichier${n > 1 ? "s" : ""} sous ${MINIMUM} caractères, pas lu${n > 1 ? "s" : ""} : ${g.slice(0, 6).map((x) => `${x.nom} (${x.longueur})`).join(", ")}${n > 6 ? "…" : ""}.` : "Aucun texte de moins de 100 caractères : tout est lu."].filter(Boolean).join(" ");
  dater();
}
function dater() { // la vitesse déplace tous les repères
  let t = 0, meta = ";FFMETADATA1\n";
  [...liste.children].forEach((li, i) => {
    const c = livre.chapitres[i], fin = t + duree(c);
    li.querySelector("time").textContent = heure(t);
    meta += `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.trunc(t * 1000)}\nEND=${Math.trunc(fin * 1000)}\ntitle=${protege(c.titre)}\n`; t = fin;
  });
  $("#meta").textContent = meta;
  $("#mesure").textContent = `Livre audio estimé : ${lisible(t)}, environ ${poids(t)}.`;
  $("#taille").textContent = `Environ ${poids(t)} pour ${lisible(t)}`; $("#total").textContent = `${livre.chapitres.length} anneaux, ${lisible(t)}`;
}
function montrer() {
  const n = livre.chapitres.length, c = livre.chapitres[choisi], prets = Math.max(1, Math.ceil(fait));
  $("#numero").textContent = `${choisi + 1} / ${n}`;
  hote.setAttribute("aria-valuemax", prets); hote.setAttribute("aria-valuenow", choisi + 1); hote.setAttribute("aria-valuetext", c.titre);
  $$(".avant").forEach((b) => b.setAttribute("aria-disabled", choisi === 0)); $$(".apres").forEach((b) => b.setAttribute("aria-disabled", choisi >= prets - 1));
  detailler();
  [...liste.children].forEach((li, i) => {
    li.className = i < fait ? "" : "vide"; const b = li.firstChild;
    if (i === choisi) { if (!b.hasAttribute("aria-current")) { b.setAttribute("aria-current", "true"); liste.scrollTop = li.offsetTop - liste.clientHeight / 2 + 20; } } else b.removeAttribute("aria-current");
  });
  depart.textContent = marche ? "Mettre en pause" : fait >= n ? "Recommencer" : fait > 0 ? "Convertir la suite" : "Convertir le livre";
  ecran();
}
function ecran() {
  if (!scene) return;
  const n = livre.chapitres.length, c = livre.chapitres[choisi], plein = Math.floor(fait);
  const faites = somme(plein) + (plein < n ? duree(livre.chapitres[plein]) * (fait - plein) : 0);
  scene.ecran({ gauche: mots || `${choisi + 1}. ${court(c)}`.replace(/^\d+\. (?=Chapitre)/, ""), droite: marche || fait < n ? `M4B ${lisible(faites)}` : `${lisible(duree(c))} sur ${lisible(somme())}`, fait, total: n });
}
function choisir(i, geste) { choisi = borne(i, 0, Math.max(0, Math.ceil(fait) - 1)); scene?.choisir(choisi, geste); scene?.avancer(fait, !!marche); montrer(); }

let vu = null;
function detailler() { // le chapitre choisi : son texte, sa gravure, ses repères
  const c = livre.chapitres[choisi], t = somme(choisi);
  $("#f-temps").textContent = `De ${heure(t)} à ${heure(t + duree(c))}`;
  if (vu === c) return; vu = c;
  if (enCours && !marche) taire();
  $("#extrait-lu").textContent = c.debut; if (!enCours) texteEcoute.textContent = c.debut;
  $("#f-titre").textContent = c.titre; $("#f-sous").textContent = c.sous || "";
  const g = c.gravure || (livre.gravures || livre.page ? livre.page : ""), i = $("#gravure");
  i.hidden = !g; if (g && (!recit() || position > 2.5)) { i.src = g; i.alt = c.legende ? `Gravure : ${c.legende}` : "Page de titre de l’édition."; }
  $("#legende").textContent = c.legende || (g ? "Page de titre" : "");
  scene?.texte(c.debut || c.titre);
  if (livre.gravures && scene && (!marche || !marche.page || performance.now() - marche.page > 650)) { scene.gravure(g); if (marche) marche.page = performance.now(); }
}

/* ---- Conversion simulée : étapes et messages proches de worker.py ---- */
function arreter() { if (!marche) return; cancelAnimationFrame(marche.image); marche = null; vu = null; scene?.avancer(fait, false); montrer(); }
function noter(i) { ligne(`[${i + 1}/${livre.chapitres.length}] Génération audio : ${livre.chapitres[i].titre}...`); }
function ouvrirJournal() {
  livre.debutee = true;
  journal.replaceChildren();
  ligne("Extraction du texte de l'EPUB...");
  livre.ignores.forEach((g) => ligne(`Texte de moins de 100 caractères ignoré : ${g.nom}`, "quiet"));
  ligne(`${livre.chapitres.length} chapitres trouvés.`);
}
function finir() {
  ligne("Début de l'assemblage avec FFmpeg..."); ligne("Ajout du fichier M4B à la bibliothèque Calibre...");
  ligne("Format M4B ajouté avec succès.", "ok"); ligne("(simulation : aucun fichier n’a été créé)", "quiet");
  annoncer(`Simulation terminée : ${livre.chapitres.length} textes lus, durée estimée ${lisible(somme())}. L’EPUB reste dans la bibliothèque.`);
}
function passer(vers) { for (let i = Math.floor(fait); i < Math.floor(vers); i++) { ligne(`   -> OK : ${nomMp3(livre.chapitres[i], i)}`); if (i + 1 < livre.chapitres.length && i + 1 < vers) noter(i + 1); } fait = vers; }
function convertir(jusqua = livre.chapitres.length) {
  if (marche) return arreter();
  const n = livre.chapitres.length;
  if (fait >= n) { fait = 0; choisi = 0; }
  if (fait === 0) { ouvrirJournal(); noter(0); }
  if (reduit) { passer(jusqua); choisi = jusqua - 1; scene?.choisir(choisi); scene?.avancer(fait, false); if (jusqua === n) finir(); return montrer(); }
  const debut = fait, temps = jusqua < n ? 2200 : 3000 + 8000 * ((n - debut) / n);
  let ecoule = 0, avant = performance.now();
  const pas = (t) => {
    ecoule += Math.min(60, t - avant); avant = t;
    const u = Math.min(1, ecoule / temps), doux = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2, ici = Math.floor(fait);
    passer(debut + (jusqua - debut) * doux);
    const courant = Math.min(n - 1, Math.floor(fait));
    if (courant !== choisi) { choisi = Math.min(courant, Math.ceil(fait) - 1); scene?.choisir(choisi, true); }
    if (u >= 1) { marche = null; vu = null; if (jusqua === n) finir(); scene?.avancer(fait, false); return montrer(); }
    marche.image = requestAnimationFrame(pas);
    scene?.avancer(fait, true, Math.sin(u * Math.PI));
    if (Math.floor(fait) !== ici) montrer(); else ecran();
  };
  marche = { image: requestAnimationFrame(pas) }; montrer();
  if (jusqua === n) annoncer("Simulation lancée.");
}
depart.addEventListener("click", () => convertir());

/* ---- Livre dans la machine ---- */
async function poser(l, jusqua) {
  arreter(); taire(); if (l.page) l.image ??= await chargerImage(l.page);
  livre = l; fait = 0; choisi = 0; vu = null;
  scene?.livre(l, l.chapitres.map((c) => c.longueur)); scene?.avancer(0, false); dresserListe(); montrer();
  setTimeout(() => { if (livre === l && !marche && fait === 0) convertir(jusqua); }, reduit ? 0 : 1000);
}
$$("input[name=livre]").forEach((r) => r.addEventListener("change", () => { annoncer(""); poser(LIVRES[r.value]); }));
async function ouvrir(fichier) {
  if (!fichier) return;
  annoncer("Lecture du fichier…");
  try {
    const l = await lireEpub(fichier);
    $$("input[name=livre]").forEach((r) => { r.checked = false; });
    const libelle = $(".fichier span"); libelle.textContent = l.titre.length > 24 ? `${l.titre.slice(0, 23)}…` : l.titre;
    l.ignores.forEach((g) => { g.nom = g.nom.split("/").pop(); });
    poser({ ...l, fond: "#2C7F7B" });
    annoncer(`${l.titre} : ${l.chapitres.length} chapitres, ${l.ignores.length} fichiers trop courts.`);
    $("#mesure").classList.remove("erreur");
  } catch (e) {
    const dit = e instanceof RangeError || e instanceof TypeError ? "Ce fichier n’est pas un EPUB lisible." : e.message;
    annoncer(dit); $("#mesure").textContent = dit;
  }
}
$("#epub").addEventListener("change", (e) => { ouvrir(e.target.files[0]); e.target.value = ""; });
for (const t of ["dragenter", "dragover"]) $("#voyage").addEventListener(t, (e) => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); hote.classList.add("depot"); });
$("#voyage").addEventListener("dragleave", (e) => { if (!$("#voyage").contains(e.relatedTarget)) hote.classList.remove("depot"); });
$("#voyage").addEventListener("drop", (e) => { e.preventDefault(); hote.classList.remove("depot"); ouvrir(e.dataTransfer.files[0]); });

/* ---- Chapitres ---- */
const sauter = (d, geste) => { arreter(); choisir(choisi + d, geste); };
$$(".avant").forEach((b) => b.addEventListener("click", () => sauter(-1)));
$$(".apres").forEach((b) => b.addEventListener("click", () => sauter(1)));
hote.addEventListener("keydown", (e) => {
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -1e4, End: 1e4 }[e.key];
  if (d) { e.preventDefault(); sauter(d); }
});
const CRAN = Math.PI * 2 / 14; // un quatorzième de tour par chapitre
function tourner(angle) {
  if (marche) arreter();
  reste += angle; const d = Math.trunc(reste / CRAN); if (!d) return;
  reste -= d * CRAN; if (choisi + d >= 0) choisir(choisi + d, true);
}
const boutonDeployer = $("#deployer");
boutonDeployer.addEventListener("click", () => {
  const b = boutonDeployer.getAttribute("aria-pressed") !== "true";
  boutonDeployer.setAttribute("aria-pressed", b); scene?.deployer(b); annoncer(b ? "Bobine déployée en tour, un étage par texte." : "Bobine à plat.");
});

/* ---- Vitesse ---- */
function vitesse(v) {
  taux.value = taux2.value = v;
  $$(".taux").forEach((o) => { o.textContent = `${taux.value >= 0 ? "+" : "−"}${Math.abs(taux.value)} %`; });
  taux.setAttribute("aria-valuetext", $(".taux").textContent); taux2.setAttribute("aria-valuetext", $(".taux").textContent);
  scene?.vitesse(taux.value / 50); allonger();
}
function allonger() { scene?.duree((0.5 * RYTHME.h) / rythme() / facteur()); dater(); reglage(); detailler(); ecran(); }
$$("input[name=debit]").forEach((r) => r.addEventListener("change", () => { debit = +r.value; dater(); }));
for (const r of [taux, taux2]) r.addEventListener("input", () => vitesse(r.value));

/* ---- Aperçu des voix du navigateur ---- */
const synth = window.speechSynthesis, choixVoix = $("#voice"), lecteurs = $$(".lire"), texteEcoute = $("#excerpt-text");
const duPlugin = [...voix.options].map((o) => o.value);
let dispo = [], enCours = null, original = "";
// « Microsoft Denise Online (Natural) - French (France) » -> « fr-FR-DeniseNeural »
function nomPlugin(v) {
  const m = v?.name.match(/Microsoft (\w+?)(Multilingual| Multilingual)? Online \(Natural\)/);
  return m ? `${v.lang}-${m[1]}${m[2] ? "Multilingual" : ""}Neural` : null;
}
function reglage() { $("#plugin-setting").textContent = `${nomPlugin(dispo[choixVoix.value]) || voix.value} · ${tauxTexte()}`; }
function accorder() { const i = dispo.findIndex((v) => nomPlugin(v) === voix.value); if (i >= 0) choixVoix.value = i; reglage(); }
function chargerVoix() {
  const toutes = synth.getVoices(), fr = toutes.filter((v) => /^fr/i.test(v.lang)), l = fr.length ? fr : toutes.filter((v) => /^en/i.test(v.lang));
  if (!l.length) return;
  const rang = (v) => { const p = nomPlugin(v); return p ? (duPlugin.includes(p) ? 0 : 1) : 2; };
  dispo = l.sort((a, b) => rang(a) - rang(b) || a.name.localeCompare(b.name));
  choixVoix.replaceChildren(...dispo.map((v, i) => new Option((nomPlugin(v) ? "★ " : "") + v.name.replace(/^Microsoft /, "").replace(/ - .*$/, ""), i)));
  const n = dispo.filter(nomPlugin).length;
  $("#voice-note").textContent = n ? `${n} voix neuronales en ligne (★), du même service que celles du plugin.`
    : "Votre navigateur ne propose pas les voix neuronales Edge : l’aperçu utilise une voix du système. Ouvrez cette page dans Microsoft Edge pour vous faire une idée du rendu.";
  accorder();
}
function surligner(a, b) {
  if (a == null) { texteEcoute.textContent = original; return; }
  texteEcoute.replaceChildren(original.slice(0, a), Object.assign(document.createElement("span"), { className: "on", textContent: original.slice(a, b) }), original.slice(b));
}
function taire() {
  if (!enCours) return;
  enCours = null; mots = ""; lecteurs.forEach((b) => { b.textContent = "Écouter ce chapitre"; }); surligner(null); texteEcoute.textContent = livre.chapitres[choisi].debut; scene?.parler(false); ecran(); synth.cancel();
}
if (!synth) { lecteurs.forEach((b) => { b.disabled = true; }); $("#voice-note").textContent = "Ce navigateur ne sait pas lire de texte à voix haute : l’aperçu est indisponible."; }
else { chargerVoix(); synth.addEventListener?.("voiceschanged", chargerVoix); addEventListener("pagehide", taire); }
function parler() {
  if (enCours) return taire();
  arreter(); synth.cancel(); original = livre.chapitres[choisi].debut;
  const u = new SpeechSynthesisUtterance(original), v = dispo[choixVoix.value];
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "fr-FR";
  u.rate = facteur();
  u.onboundary = (e) => {
    if (e.name !== "word" || enCours !== u) return;
    const fin = e.charIndex + Math.max(1, original.slice(e.charIndex).search(/[\s,.;:!?’]|$/));
    surligner(e.charIndex, fin); mots = `« ${original.slice(e.charIndex, e.charIndex + 60).split(" ").slice(0, 6).join(" ")}… »`; ecran();
  };
  u.onend = u.onerror = () => { if (enCours === u) taire(); };
  enCours = u; lecteurs.forEach((b) => { b.textContent = "Arrêter la lecture"; }); texteEcoute.textContent = original; texteEcoute.scrollTop = 0; scene?.parler(true); synth.speak(u);
}
lecteurs.forEach((b) => b.addEventListener("click", parler));
choixVoix.addEventListener("change", () => { const p = nomPlugin(dispo[choixVoix.value]); if (duPlugin.includes(p)) { voix.value = p; direVoix(); } reglage(); });
function direVoix() {
  scene?.voix(voix.selectedOptions[0].textContent); allonger();
  $$("[data-voix]").forEach((b) => b.setAttribute("aria-pressed", FEMMES.test(b.dataset.voix) === FEMMES.test(voix.value)));
}
voix.addEventListener("change", () => { direVoix(); accorder(); });
$$("[data-voix]").forEach((b) => b.addEventListener("click", () => { voix.value = b.dataset.voix; direVoix(); accorder(); }));

/* ---- Récit : la page dit où l'on est, la scène suit ---- */
const voyage = $("#voyage"), etapes = $$(".etape");
const FONDS = { clair: ["#e27a35", "#efa92c", "#d9602a", "#a9b05a", "#f3e3c3", "#f3e3c3"], sombre: ["#3a1a0b", "#4a300a", "#451608", "#2b3012", "#1c0f08", "#1c0f08"] };
const recit = () => racine.classList.contains("recit");
const rvb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function peindre() {
  const f = FONDS[sombre() ? "sombre" : "clair"], i = Math.min(4, Math.floor(position)), t = position - i, a = rvb(f[i]), b = rvb(f[i + 1]);
  voyage.style.setProperty("--teinte", `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(" ")})`); voyage.style.setProperty("--p", position.toFixed(3));
  $(".rayures").style.opacity = position > 0 ? Math.max(0, 1 - position * 1.6) * (sombre() ? 0.32 : 1) : "";
}
function situer(vite) { // chaque étape s'installe pendant que sa carte monte
  if (!recit()) return;
  const y = scrollY, h = innerHeight; let p = 0;
  for (const s of etapes) p += borne((y - (s.offsetTop - h * 0.9)) / (h * 0.8), 0, 1);
  if (p !== position) { if (p > 2.5 && position <= 2.5) vu = null; position = p; peindre(); }
  scene?.recit(p, vite);
  // descendre la page enregistre aussi : la bobine est pleine quand elle quitte la machine
  const n = livre.chapitres.length, but = Math.floor(n * borne((p - 0.6) / 2.2, 0, 1));
  if (!marche && livre.debutee && fait < but) { passer(but); choisi = Math.min(choisi, n - 1); if (but === n) finir(); scene?.choisir(choisi, true); scene?.avancer(fait, false); montrer(); }
  else if (vu === null) detailler();
}
function mesurer() {
  if (!scene) return;
  $$(".carte").forEach((c) => c.style.setProperty("--h", `${Math.min(c.offsetHeight, innerHeight - 32)}px`));
  const l = innerWidth, h = hote.clientHeight, r = $(".place").getBoundingClientRect(), haut = r.top + scrollY, etroit = l <= 760;
  const place = { x0: r.left / l, x1: r.right / l, y0: haut / h, y1: (haut + r.height) / h };
  scene.cadrer([place, ...etapes.map((s) => (etroit ? { x0: 0.02, x1: 0.98, y0: 0.03, y1: 0.45 } : s.dataset.cote === "d" ? { x0: 0.03, x1: 0.57, y0: 0.05, y1: 0.95 } : { x0: 0.43, x1: 0.97, y0: 0.05, y1: 0.95 }))]);
  situer();
}
addEventListener("scroll", () => situer(), { passive: true });

/* ---- Départ ---- */
donnees.then(async () => {
  dresserListe(); vitesse(0); montrer(); direTheme();
  try {
    const { creerScene } = await import("./scene.js");
    scene = creerScene(hote, {
      reduit, surTour: tourner, surChoix: (i) => { arreter(); choisir(i); }, surLivre: () => convertir(), surLacher: () => { reste = 0; },
      surVitesse: (v) => { const p = Math.round(v * 10) * 5; if (p !== +taux.value) vitesse(p); },
    });
    hote.classList.add("prete"); window.machine = scene;
    if (!reduit) racine.classList.add("recit");
    scene.theme(sombre()); direVoix(); mesurer(); situer(true); new ResizeObserver(mesurer).observe(hote); etapes.forEach((s) => new ResizeObserver(mesurer).observe(s.firstElementChild));
  } catch (e) { console.warn("Vue 3D indisponible :", e.message); }
  await poser(LIVRES.tour, DEPART);
}).catch(() => annoncer("Les données des livres n’ont pas pu être chargées."));
