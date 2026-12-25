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
  $("meta[name=theme-color]").content = sombre() ? "#143250" : "#a9d4f4"; scene?.theme(sombre());
}
boutonTheme.addEventListener("click", () => {
  if (sombre()) delete racine.dataset.theme; else racine.dataset.theme = "sombre";
  try { localStorage.setItem("calibaudio-theme", sombre() ? "sombre" : "clair"); } catch { /* choix non retenu */ }
  direTheme();
});

/* ---- Livres d'exemple : titres réels de Jules Verne, longueurs inventées ---- */
const romain = (n) => [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]].reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, "");
const NOMS = {
  1: "Dans lequel Phileas Fogg et Passepartout s’acceptent réciproquement, l’un comme maître, l’autre comme domestique",
  2: "Où Passepartout est convaincu qu’il a enfin trouvé son idéal",
  3: "Où s’engage une conversation qui pourra coûter cher à Phileas Fogg",
  4: "Dans lequel Phileas Fogg stupéfie Passepartout, son domestique",
  5: "Dans lequel une nouvelle valeur apparaît sur la place de Londres",
  36: "Dans lequel Phileas Fogg fait prime de nouveau sur le marché",
  37: "Dans lequel il est prouvé que Phileas Fogg n’a rien gagné à faire ce tour du monde, si ce n’est le bonheur",
};
const LIVRES = {
  tour: {
    titre: "Le Tour du monde en quatre-vingts jours", auteur: "Jules Verne", fond: "#23598F", encre: "#FFF6E3",
    chapitres: Array.from({ length: 37 }, (_, i) => ({ titre: `Chapitre ${romain(i + 1)}${NOMS[i + 1] ? ` — ${NOMS[i + 1]}` : ""}`, court: `Chapitre ${romain(i + 1)}`, longueur: Math.round(10800 + 4200 * Math.sin(i * 2.3) + 1700 * Math.cos(i * 5.1)) })),
    ignores: [{ nom: "Couverture", longueur: 0 }, { nom: "Page de titre", longueur: 53 }],
    texte: "En l’année 1872, la maison portant le numéro 7 de Saville-row, Burlington Gardens, était habitée par Phileas Fogg, esq., l’un des membres les plus singuliers et les plus remarqués du Reform-Club de Londres",
  },
  essai: {
    titre: "Carnet d’essai", auteur: "Livre inventé pour la page", fond: "#E9573B", encre: "#FFF6E3",
    chapitres: [["Avant-propos", 1900], ["Le départ", 14200], ["Partie 3", 5200], ["La traversée", 21800], ["Le port", 9400], ["Notes", 3100]].map(([titre, longueur]) => ({ titre, longueur })),
    ignores: [{ nom: "Couverture", longueur: 0 }, { nom: "Dédicace", longueur: 41 }, { nom: "Fin", longueur: 3 }],
    note: "« Partie 3 » est absente de la table des matières : le plugin lui donne ce nom.",
    texte: "Un carnet, une gare, un bateau. Ce texte a été écrit pour l’essai et ne raconte presque rien, mais il se lit à voix haute",
  },
};

/* ---- État et calculs ---- */
const CARACTERES_PAR_SECONDE = 15, DEBIT = 48000; // hypothèse de la page ; débit par défaut du plugin (config.py)
const DEPART = 21;
let livre = LIVRES.tour, fait = 0, choisi = 0, marche = null, scene = null, mots = "", reste = 0;
const taux = $("#rate"), taux2 = $("#rate2"), voix = $("#voix"), depart = $("#start"), hote = $("#machine");
const facteur = () => 1 + taux.value / 100;
const tauxTexte = () => `${taux.value >= 0 ? "+" : ""}${taux.value}%`;
const duree = (c) => c.longueur / CARACTERES_PAR_SECONDE / facteur();
const somme = (n = livre.chapitres.length) => livre.chapitres.slice(0, n).reduce((s, c) => s + duree(c), 0);
const deux = (n) => String(n).padStart(2, "0");
const heure = (s) => `${Math.floor(s / 3600)}:${deux(Math.floor(s / 60) % 60)}:${deux(Math.floor(s) % 60)}`;
const lisible = (s) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${deux(m % 60)}` : m ? `${m} min` : `${Math.round(s)} s`; };
const poids = (s) => { const mo = (s * DEBIT) / 8 / 1e6; return `${mo.toLocaleString("fr-FR", { maximumFractionDigits: mo < 10 ? 1 : 0 })} Mo`; };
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
    b.type = "button"; b.style.setProperty("--c", ["#2E8FE6", "#F4B52E", "#E9573B", "#D9C49A", "#6FC3B2", "#23598F"][i % 6]);
    s.textContent = c.titre; b.title = c.titre; b.addEventListener("click", () => { if (i >= fait) { arreter(); fait = i + 1; } choisir(i); }); b.append(s, h); li.append(b); return li;
  }));
  $("#nom-livre").textContent = livre.titre;
  const g = livre.ignores, n = g.length;
  $("#ignores").textContent = [n ? `${n} fichier${n > 1 ? "s" : ""} sous ${MINIMUM} caractères, pas lu${n > 1 ? "s" : ""} : ${g.slice(0, 6).map((x) => `${x.nom} (${x.longueur})`).join(", ")}${n > 6 ? "…" : ""}.` : "Aucun fichier trop court.", livre.note].filter(Boolean).join(" ");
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
}
function montrer() {
  const n = livre.chapitres.length, c = livre.chapitres[choisi], prets = Math.max(1, Math.ceil(fait));
  $("#numero").textContent = `${choisi + 1} / ${n}`;
  hote.setAttribute("aria-valuemax", prets); hote.setAttribute("aria-valuenow", choisi + 1); hote.setAttribute("aria-valuetext", c.titre);
  $("#avant").setAttribute("aria-disabled", choisi === 0); $("#apres").setAttribute("aria-disabled", choisi >= prets - 1);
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

/* ---- Conversion simulée : étapes et messages proches de worker.py ---- */
function arreter() { if (!marche) return; cancelAnimationFrame(marche.image); marche = null; scene?.avancer(fait, false); montrer(); }
function noter(i) { ligne(`[${i + 1}/${livre.chapitres.length}] Génération audio : ${livre.chapitres[i].titre}...`); }
function ouvrirJournal() {
  journal.replaceChildren();
  ligne("Extraction du texte de l'EPUB...");
  livre.ignores.forEach((g) => ligne(`Texte de moins de 100 caractères ignoré : ${g.nom}`, "quiet"));
  ligne(`${livre.chapitres.length} chapitres trouvés.`);
}
function finir() {
  ligne("Début de l'assemblage avec FFmpeg..."); ligne("Ajout du fichier M4B à la bibliothèque Calibre...");
  ligne("Format M4B ajouté avec succès.", "ok"); ligne("(simulation : aucun fichier n’a été créé)", "quiet");
  annoncer(`Simulation terminée : ${livre.chapitres.length} chapitres, ${lisible(somme())} estimées. L’EPUB reste dans la bibliothèque.`);
}
function passer(vers) { for (let i = Math.floor(fait); i < Math.floor(vers); i++) { ligne(`   -> OK : ${nomMp3(livre.chapitres[i], i)}`); if (i + 1 < livre.chapitres.length && i + 1 < vers) noter(i + 1); } fait = vers; }
function convertir(jusqua = livre.chapitres.length) {
  if (marche) return arreter();
  const n = livre.chapitres.length;
  if (fait >= n) { fait = 0; choisi = 0; }
  if (fait === 0) { ouvrirJournal(); noter(0); }
  if (reduit) { passer(jusqua); choisi = jusqua - 1; scene?.choisir(choisi); scene?.avancer(fait, false); if (jusqua === n) finir(); return montrer(); }
  const debut = fait, temps = jusqua < n ? 2200 : 2600 + 6400 * ((n - debut) / n);
  let ecoule = 0, avant = performance.now();
  const pas = (t) => {
    ecoule += Math.min(60, t - avant); avant = t;
    const u = Math.min(1, ecoule / temps), doux = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2, ici = Math.floor(fait);
    passer(debut + (jusqua - debut) * doux);
    const courant = Math.min(n - 1, Math.floor(fait));
    if (courant !== choisi) { choisi = Math.min(courant, Math.ceil(fait) - 1); scene?.choisir(choisi, true); }
    if (u >= 1) { marche = null; if (jusqua === n) finir(); scene?.avancer(fait, false); return montrer(); }
    marche.image = requestAnimationFrame(pas);
    scene?.avancer(fait, true, Math.sin(u * Math.PI));
    if (Math.floor(fait) !== ici) montrer(); else ecran();
  };
  marche = { image: requestAnimationFrame(pas) }; montrer();
  if (jusqua === n) annoncer("Simulation lancée.");
}
depart.addEventListener("click", () => convertir());

/* ---- Livre dans la machine ---- */
function poser(l, jusqua) {
  arreter(); taire(); livre = l; fait = 0; choisi = 0; racine.style.setProperty("--livre", l.fond);
  scene?.livre(l, l.chapitres.map((c) => c.longueur)); scene?.avancer(0, false); dresserListe(); montrer();
  setTimeout(() => { if (livre === l && !marche && fait === 0) convertir(jusqua); }, reduit ? 0 : 1100);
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
    poser({ ...l, fond: "#1E6B62", encre: "#FFF6E3", texte: l.chapitres.map((c) => c.titre).slice(0, 30).join(", ") || l.titre });
    annoncer(`${l.titre} : ${l.chapitres.length} chapitres, ${l.ignores.length} fichiers trop courts.`);
    $("#mesure").classList.remove("erreur");
  } catch (e) {
    const dit = e instanceof RangeError || e instanceof TypeError ? "Ce fichier n’est pas un EPUB lisible." : e.message;
    annoncer(dit); $("#mesure").textContent = dit;
  }
}
$("#epub").addEventListener("change", (e) => { ouvrir(e.target.files[0]); e.target.value = ""; });
for (const t of ["dragenter", "dragover"]) $(".hero").addEventListener(t, (e) => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); hote.classList.add("depot"); });
$(".hero").addEventListener("dragleave", (e) => { if (!$(".hero").contains(e.relatedTarget)) hote.classList.remove("depot"); });
$(".hero").addEventListener("drop", (e) => { e.preventDefault(); hote.classList.remove("depot"); ouvrir(e.dataTransfer.files[0]); });

/* ---- Chapitres ---- */
const sauter = (d, geste) => { arreter(); choisir(choisi + d, geste); };
$("#avant").addEventListener("click", () => sauter(-1));
$("#apres").addEventListener("click", () => sauter(1));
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
  boutonDeployer.setAttribute("aria-pressed", b); scene?.deployer(b);
});

/* ---- Vitesse ---- */
function vitesse(v) {
  taux.value = taux2.value = v;
  $$(".taux").forEach((o) => { o.textContent = `${taux.value >= 0 ? "+" : "−"}${Math.abs(taux.value)} %`; });
  taux.setAttribute("aria-valuetext", $(".taux").textContent); taux2.setAttribute("aria-valuetext", $(".taux").textContent);
  scene?.vitesse(taux.value / 50); scene?.duree(0.5 / facteur()); dater(); reglage(); ecran();
}
for (const r of [taux, taux2]) r.addEventListener("input", () => vitesse(r.value));

/* ---- Aperçu des voix du navigateur ---- */
const synth = window.speechSynthesis, choixVoix = $("#voice"), lire = $("#play"), extrait = $("#excerpt-text"), original = extrait.textContent;
const duPlugin = [...voix.options].map((o) => o.value);
let dispo = [], enCours = null;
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
  if (a == null) { extrait.textContent = original; return; }
  extrait.replaceChildren(original.slice(0, a), Object.assign(document.createElement("span"), { className: "on", textContent: original.slice(a, b) }), original.slice(b));
}
function taire() {
  if (!enCours) return;
  enCours = null; mots = ""; lire.textContent = "Écouter l’extrait"; surligner(null); scene?.parler(false); ecran(); synth.cancel();
}
if (!synth) { lire.disabled = true; $("#voice-note").textContent = "Ce navigateur ne sait pas lire de texte à voix haute : l’aperçu est indisponible."; }
else { chargerVoix(); synth.addEventListener?.("voiceschanged", chargerVoix); addEventListener("pagehide", taire); }
lire.addEventListener("click", () => {
  if (enCours) return taire();
  arreter(); synth.cancel();
  const u = new SpeechSynthesisUtterance(original), v = dispo[choixVoix.value];
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "fr-FR";
  u.rate = facteur();
  u.onboundary = (e) => {
    if (e.name !== "word" || enCours !== u) return;
    const fin = e.charIndex + Math.max(1, original.slice(e.charIndex).search(/[\s,.;:!?’]|$/));
    surligner(e.charIndex, fin); mots = `« ${original.slice(e.charIndex, e.charIndex + 60).split(" ").slice(0, 6).join(" ")}… »`; ecran();
  };
  u.onend = u.onerror = () => { if (enCours === u) taire(); };
  enCours = u; lire.textContent = "Arrêter la lecture"; scene?.parler(true); synth.speak(u);
});
choixVoix.addEventListener("change", () => { const p = nomPlugin(dispo[choixVoix.value]); if (duPlugin.includes(p)) { voix.value = p; direVoix(); } reglage(); });
const direVoix = () => scene?.voix(voix.selectedOptions[0].textContent);
voix.addEventListener("change", () => { direVoix(); accorder(); });

/* ---- Départ ---- */
dresserListe(); vitesse(0); montrer(); direTheme();
import("./scene.js").then(({ creerScene }) => {
  scene = creerScene(hote, {
    reduit, surTour: tourner, surChoix: (i) => { arreter(); choisir(i); }, surLivre: () => convertir(), surLacher: () => { reste = 0; },
    surVitesse: (v) => { const p = Math.round(v * 10) * 5; if (p !== +taux.value) vitesse(p); },
  });
  hote.classList.add("prete"); window.machine = scene;
  scene.theme(sombre()); vitesse(taux.value); direVoix();
}).catch((e) => { console.warn("Vue 3D indisponible :", e.message); }).finally(() => { if (livre === LIVRES.tour && fait === 0 && !marche) poser(LIVRES.tour, DEPART); });
