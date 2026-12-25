// Lecture d'un EPUB dans le navigateur, avec les règles de découpage du plugin (worker.py, extract_text_from_epub).
// Rien n'est envoyé : le fichier est lu en mémoire.
export const MINIMUM = 100; // en dessous, le plugin ignore le fichier interne
const LIMITE = 150e6;

async function ouvrirZip(fichier) {
  const octets = new Uint8Array(await fichier.arrayBuffer()), vue = new DataView(octets.buffer), noms = new TextDecoder();
  let fin = octets.length - 22;
  const butee = Math.max(0, fin - 65535);
  while (fin >= butee && vue.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < butee) throw new Error("Ce fichier n’est pas un EPUB lisible.");
  const entrees = new Map();
  for (let n = vue.getUint16(fin + 10, true), p = vue.getUint32(fin + 16, true); n > 0; n--) {
    const long = vue.getUint16(p + 28, true);
    entrees.set(noms.decode(octets.subarray(p + 46, p + 46 + long)), { methode: vue.getUint16(p + 10, true), taille: vue.getUint32(p + 20, true), debut: vue.getUint32(p + 42, true) });
    p += 46 + long + vue.getUint16(p + 30, true) + vue.getUint16(p + 32, true);
  }
  return {
    a: (nom) => entrees.has(nom),
    async lire(nom) {
      const e = entrees.get(nom);
      if (!e) throw new Error(`Fichier absent de l’EPUB : ${nom}`);
      const d = e.debut + 30 + vue.getUint16(e.debut + 26, true) + vue.getUint16(e.debut + 28, true);
      const brut = octets.subarray(d, d + e.taille);
      if (!e.methode) return noms.decode(brut);
      return new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    },
  };
}

const xml = (texte) => new DOMParser().parseFromString(texte, "application/xml");
const tous = (noeud, nom) => [...noeud.getElementsByTagNameNS("*", nom)];
const net = (t) => (t || "").trim().split(/\s+/).join(" ");
function resoudre(base, lien) {
  const parties = base.split("/").slice(0, -1);
  let chemin = lien.split("#")[0];
  try { chemin = decodeURIComponent(chemin); } catch { /* nom laissé tel quel */ }
  for (const p of chemin.split("/")) if (p === "..") parties.pop(); else if (p && p !== ".") parties.push(p);
  return parties.join("/");
}

// Même parcours que le TextExtractor du plugin : tout le texte, sauf head, script, style et svg.
const decodeur = document.createElement("textarea");
export function texteLu(html) {
  const morceaux = [], fermes = [];
  const jeton = /<!--[\s\S]*?-->|<[!?][^>]*>|<\/([a-z][^\s>]*)[^>]*>|<([a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
  for (const [tout, fin, debut, reste] of html.matchAll(jeton)) {
    const nom = (fin || debut || "").toLowerCase();
    if (debut) { if (/^(head|script|style|svg)$/.test(nom) && !reste.endsWith("/")) fermes.push(nom); }
    else if (fin) { if (fermes.includes(nom)) fermes.length = fermes.indexOf(nom); }
    else if (!fermes.length && !/^<[!?]/.test(tout)) morceaux.push(tout);
  }
  decodeur.innerHTML = morceaux.join(" ").replace(/</g, "&lt;");
  return net(decodeur.value);
}

async function titres(zip, opf, base, elements) {
  const carte = new Map(), noter = (nom, titre) => { if (nom && titre && !carte.has(nom)) carte.set(nom, titre); };
  const nav = elements.find((e) => (e.getAttribute("properties") || "").split(/\s+/).includes("nav"));
  if (nav) {
    const ici = resoudre(base, nav.getAttribute("href")), doc = xml(await zip.lire(ici));
    const table = tous(doc, "nav").find((n) => [...n.attributes].some((a) => a.localName === "type" && a.value === "toc"));
    if (table) for (const a of tous(table, "a")) noter(resoudre(ici, a.getAttribute("href") || ""), net(a.textContent));
  }
  const ncx = elements.find((e) => e.getAttribute("media-type") === "application/x-dtbncx+xml");
  if (!carte.size && ncx) {
    const ici = resoudre(base, ncx.getAttribute("href"));
    for (const point of tous(xml(await zip.lire(ici)), "navPoint")) noter(resoudre(ici, tous(point, "content")[0]?.getAttribute("src") || ""), net(tous(point, "text")[0]?.textContent));
  }
  return carte;
}

export async function lireEpub(fichier) {
  if (fichier.size > LIMITE) throw new Error("Ce fichier dépasse 150 Mo : trop lourd pour cet essai.");
  if (!("DecompressionStream" in window)) throw new Error("Ce navigateur est trop ancien pour ouvrir un EPUB ici.");
  const zip = await ouvrirZip(fichier);
  if (!zip.a("META-INF/container.xml")) throw new Error("Ce fichier n’est pas un EPUB lisible.");
  if (zip.a("META-INF/encryption.xml")) {
    const polices = /idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc/;
    if (tous(xml(await zip.lire("META-INF/encryption.xml")), "EncryptedData").some((d) => !polices.test(tous(d, "EncryptionMethod")[0]?.getAttribute("Algorithm") || "")))
      throw new Error("Cet EPUB semble protégé : son texte ne peut pas être lu.");
  }
  const base = tous(xml(await zip.lire("META-INF/container.xml")), "rootfile")[0]?.getAttribute("full-path");
  if (!base) throw new Error("Ce fichier n’est pas un EPUB lisible.");
  const opf = xml(await zip.lire(base)), elements = tous(opf, "item");
  const parId = new Map(elements.map((e) => [e.getAttribute("id"), e]));
  const refs = tous(opf, "itemref"), lineaire = (r) => (r.getAttribute("linear") || "yes") === "yes";
  const carte = await titres(zip, opf, base, elements).catch(() => new Map());
  const chapitres = [], ignores = [];
  for (const ref of [...refs.filter(lineaire), ...refs.filter((r) => !lineaire(r))]) { // l'ordre de Calibre
    const e = parId.get(ref.getAttribute("idref"));
    if (!e || !/html|xml/.test(e.getAttribute("media-type") || "")) continue;
    const nom = resoudre(base, e.getAttribute("href") || "");
    if (!zip.a(nom)) continue;
    const texte = texteLu(await zip.lire(nom)), longueur = [...texte].length;
    if (longueur < MINIMUM) ignores.push({ nom, longueur });
    else chapitres.push({ titre: carte.get(nom) || `Partie ${chapitres.length + 1}`, longueur, debut: texte.length > 420 ? `${texte.slice(0, 420).replace(/\s\S*$/, "")} …` : texte });
  }
  if (!chapitres.length) throw new Error("Aucun chapitre ou texte trouvé dans l’EPUB.");
  return { titre: net(tous(opf, "title")[0]?.textContent) || fichier.name, auteur: net(tous(opf, "creator")[0]?.textContent), chapitres, ignores };
}
