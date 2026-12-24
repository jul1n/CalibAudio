const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- Aperçu des voix
// Voix proposées par défaut dans le plugin (config.py)
const PLUGIN_VOICES = ["fr-FR-RemyMultilingualNeural", "fr-FR-YvetteNeural", "fr-FR-YvesNeural", "fr-FR-DeniseNeural", "fr-FR-HenriNeural", "fr-FR-VivienneMultilingualNeural"];
const select = $("#voice"), rate = $("#rate"), play = $("#play"), textEl = $("#excerpt-text");
const synth = window.speechSynthesis;
const original = textEl.textContent;
let voices = [];

// « Microsoft Denise Online (Natural) - French (France) » -> « fr-FR-DeniseNeural »
function pluginName(v) {
  const m = v.name.match(/Microsoft (\w+)( Multilingual)? Online \(Natural\)/);
  if (!m) return null;
  return `${v.lang}-${m[1]}${m[2] ? "Multilingual" : ""}Neural`;
}
const rateText = () => `${rate.value >= 0 ? "+" : ""}${rate.value}%`;

function loadVoices() {
  if (!synth) return;
  const all = synth.getVoices().filter((v) => /^fr/i.test(v.lang));
  const list = all.length ? all : synth.getVoices().filter((v) => /^en/i.test(v.lang));
  if (!list.length) return;
  // Les voix neuronales d'abord, celles du plugin en tête
  const rank = (v) => { const p = pluginName(v); return p ? (PLUGIN_VOICES.includes(p) ? 0 : 1) : 2; };
  voices = list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  select.replaceChildren(...voices.map((v, i) => {
    const o = document.createElement("option");
    o.value = i;
    o.textContent = (pluginName(v) ? "★ " : "") + v.name.replace(/^Microsoft /, "").replace(/ - .*$/, "");
    return o;
  }));
  const neural = voices.filter(pluginName).length;
  $("#voice-note").textContent = neural
    ? `${neural} voix neuronales en ligne (★), du même service que celles du plugin.`
    : "Votre navigateur ne propose pas les voix neuronales Edge : l’aperçu utilise une voix du système. Ouvrez cette page dans Microsoft Edge pour vous faire une idée du rendu.";
  updateSetting();
}
function updateSetting() {
  const v = voices[select.value];
  $("#rate-out").textContent = `${rate.value >= 0 ? "+" : ""}${rate.value} %`;
  $("#plugin-setting").textContent = `${(v && pluginName(v)) || "fr-FR-DeniseNeural"} · ${rateText()}`;
}

if (!synth) {
  play.disabled = true;
  $("#voice-note").textContent = "Ce navigateur ne sait pas lire de texte à voix haute : l’aperçu est indisponible.";
} else {
  loadVoices();
  synth.addEventListener?.("voiceschanged", loadVoices);
}
select.addEventListener("change", updateSetting);
rate.addEventListener("input", updateSetting);

function highlight(start, end) {
  if (start == null) { textEl.textContent = original; return; }
  textEl.replaceChildren(original.slice(0, start), Object.assign(document.createElement("span"), { className: "on", textContent: original.slice(start, end) }), original.slice(end));
}
play.addEventListener("click", () => {
  if (synth.speaking) { synth.cancel(); return; }
  const u = new SpeechSynthesisUtterance(original);
  const v = voices[select.value];
  if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = 1 + rate.value / 100;
  u.onboundary = (e) => {
    if (e.name !== "word") return;
    const end = original.slice(e.charIndex).search(/[\s,.;:!?’]|$/);
    highlight(e.charIndex, e.charIndex + Math.max(1, end));
  };
  const reset = () => { play.textContent = "▶ Écouter"; highlight(null); };
  u.onend = reset;
  u.onerror = reset;
  play.textContent = "■ Arrêter";
  synth.speak(u);
});

// ---------------------------------------------------------------- Conversion simulée
// Messages proches du journal du plugin (worker.py) ; rien n'est converti ni envoyé
const CHAPTERS = [
  "Dans lequel Phileas Fogg et Passepartout s’acceptent réciproquement, l’un comme maître, l’autre comme domestique",
  "Où Passepartout est convaincu qu’il a enfin trouvé son idéal",
  "Où s’engage une conversation qui pourra coûter cher à Phileas Fogg",
  "Dans lequel Phileas Fogg stupéfie Passepartout, son domestique",
  "Dans lequel une nouvelle valeur apparaît sur la place de Londres",
];
const LAST = {
  36: "Dans lequel Phileas Fogg fait prime de nouveau sur le marché",
  37: "Dans lequel il est prouvé que Phileas Fogg n’a rien gagné à faire ce tour du monde, si ce n’est le bonheur",
};
const TOTAL = 37;
const roman = (n) => [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]].reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, "");
const log = $("#log"), bar = $("#bar"), start = $("#start");
const line = (text, cls) => {
  const p = document.createElement("p");
  p.textContent = text;
  if (cls) p.className = cls;
  log.append(p);
  log.scrollTop = log.scrollHeight;
};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

start.addEventListener("click", async () => {
  start.disabled = true;
  $("#result").hidden = true;
  log.replaceChildren();
  bar.style.width = "0";
  const voice = $("#plugin-setting").textContent.split(" · ")[0];
  line(`Voix : ${voice} · vitesse ${rateText()} · 48k`);
  line("Extraction du texte de l'EPUB...");
  await wait(500);
  line(`${TOTAL} chapitres trouvés.`);
  for (let i = 0; i < TOTAL; i++) {
    const name = CHAPTERS[i] || LAST[i + 1];
    const title = `Chapitre ${roman(i + 1)}${name ? ` — ${name}` : ""}`;
    if (i < 5 || i >= TOTAL - 2) line(`[${i + 1}/${TOTAL}] Génération audio : ${title}…`);
    else if (i === 5) line("…");
    bar.style.width = `${((i + 1) / (TOTAL + 1)) * 100}%`;
    await wait(i < 5 ? 380 : 45);
  }
  line("Début de l'assemblage avec FFmpeg...");
  await wait(700);
  line("Format M4B ajouté avec succès.", "ok");
  line("(simulation : aucun fichier n’a été créé)", "quiet");
  bar.style.width = "100%";
  $("#result").hidden = false;
  start.disabled = false;
  start.textContent = "Relancer la simulation";
});
