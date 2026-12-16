/**
 * Vérificateur FEC : contrôle la forme d'un fichier des écritures comptables
 * (article A47 A-1 du Livre des procédures fiscales, BOI-CF-IOR-60-40-20).
 *
 * Aucune dépendance, aucun envoi réseau : la même fonction tourne dans Node
 * et dans un navigateur. Les montants sont lus en centimes entiers, jamais en
 * nombres à virgule flottante, pour que l'équilibre soit exact.
 *
 * Deux niveaux :
 *  - "anomalie"  : écart à une règle écrite du texte, qu'un vérificateur ou
 *                  Test Compta Demat relèverait ;
 *  - "a-verifier": usage courant non conforme ou cas à expliquer dans le
 *                  descriptif qui accompagne le fichier.
 */

/** Les 18 champs, dans l'ordre (A47 A-1, VII et VIII ; BOI-CF-IOR-60-40-20 § 80 à 270). */
export const CHAMPS_FEC = [
  "JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib",
  "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit",
  "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise",
];

/** Variante admise quand Debit et Credit ne sont pas disponibles (BOI-CF-IOR-60-40-20 § 220 à 230). */
export const CHAMPS_FEC_SENS = [...CHAMPS_FEC.slice(0, 11), "Montant", "Sens", ...CHAMPS_FEC.slice(13)];

/** Champs complémentaires des comptabilités de trésorerie (BOI-CF-IOR-60-40-20 § 280 à 310). */
export const CHAMPS_TRESORERIE = ["DateRglt", "ModeRglt", "NatOp", "IdClient"];

/** Champs qui ne peuvent pas être vides. */
const OBLIGATOIRES = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "PieceRef", "PieceDate", "EcritureLib", "ValidDate"];

const REGLE = {
  nom: "A47 A-1 du LPF, IX (nom du fichier)",
  format: "A47 A-1 du LPF, I (fichier à plat, champs séparés)",
  entete: "BOI-CF-IOR-60-40-20 § 10 (première ligne : noms des champs)",
  champs: "A47 A-1 du LPF, VII et VIII (liste et ordre des champs)",
  vide: "BOI-CF-IOR-60-40-20 § 70 (ni « 0 » ni espaces pour une valeur absente)",
  date: "A47 A-1 du LPF, I (dates au format AAAAMMJJ)",
  montant: "BOI-CF-IOR-60-40-20 § 210 (montants numériques, côté non affecté à zéro)",
  sens: "BOI-CF-IOR-60-40-20 § 220 à 230 (Sens : D/C ou +1/-1)",
  numero: "BOI-CF-IOR-60-40-20 § 40 et 100 (numérotation croissante, sans rupture)",
  chrono: "A47 A-1 du LPF (écritures classées par ordre chronologique de validation)",
  anouveaux: "BOI-CF-IOR-60-40-20 § 100 et 110 (à-nouveaux en tête, premiers numéros)",
  equilibre: "Partie double (PCG art. 420-1) ; BOI-CF-IOR-60-40-20 § 100",
  aux: "BOI-CF-IOR-60-40-20 § 160 et 170 (compte auxiliaire et son libellé)",
  lettrage: "BOI-CF-IOR-60-40-20 § 240 (lettrage et date de lettrage)",
  devise: "BOI-CF-IOR-60-40-20 § 260 et 270 (montant en devise et code devise)",
  centralisation: "BOI-CF-IOR-60-40-20 § 60 (écritures de centralisation exclues)",
};

/**
 * Décode le contenu brut. UTF-8 d'abord (avec ou sans BOM) ; s'il est
 * invalide, ISO 8859-15 / Windows-1252, encodages des logiciels comptables.
 * @param {Uint8Array|ArrayBuffer|string} brut
 * @returns {{ texte: string, encodage: string, bom: boolean }}
 */
export function decoder(brut) {
  if (typeof brut === "string") return { texte: brut.replace(/^﻿/, ""), encodage: "texte", bom: brut.charCodeAt(0) === 0xfeff };
  const octets = brut instanceof Uint8Array ? brut : new Uint8Array(brut);
  const bom = octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf;
  try {
    return { texte: new TextDecoder("utf-8", { fatal: true }).decode(bom ? octets.subarray(3) : octets), encodage: "UTF-8", bom };
  } catch {
    return { texte: new TextDecoder("windows-1252").decode(octets), encodage: "ISO 8859-15 / Windows-1252", bom: false };
  }
}

/** AAAAMMJJ valide → "AAAA-MM-JJ", sinon null. */
export function lireDate(v) {
  if (!/^\d{8}$/.test(v)) return null;
  const a = +v.slice(0, 4), m = +v.slice(4, 6), j = +v.slice(6, 8);
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null;
  return `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
}

/**
 * Montant FEC → centimes entiers. Virgule décimale, signe « - » en tête,
 * sans séparateur de milliers. Renvoie { centimes, ecart } : `ecart` dit
 * pourquoi le format n'est pas celui du texte quand le montant reste lisible
 * (point décimal), null si tout est conforme.
 */
export function lireMontant(v) {
  const s = v.trim();
  if (s === "") return { centimes: 0, ecart: "vide" };
  let m = /^([+-]?)(\d+)(?:,(\d{1,2}))?$/.exec(s);
  let ecart = null;
  if (!m) {
    m = /^([+-]?)(\d+)\.(\d{1,2})$/.exec(s);
    if (!m) return { centimes: null, ecart: "illisible" };
    ecart = "point";
  }
  const cts = Number(m[2]) * 100 + Number((m[3] || "").padEnd(2, "0"));
  return { centimes: m[1] === "-" ? -cts : cts, ecart };
}

/** Analyse le nom : SirenFECAAAAMMJJ (date de clôture), suffixe et extension libres. */
export function lireNom(nom) {
  const base = String(nom).split(/[\\/]/).pop() || "";
  const m = /^(\d{9})FEC(\d{8})/i.exec(base);
  if (!m) return null;
  return { siren: m[1], cloture: lireDate(m[2]), majuscules: base.slice(9, 12) === "FEC" };
}

/** Clé de Luhn du SIREN. */
function sirenValide(siren) {
  let s = 0;
  for (let i = 0; i < 9; i++) {
    let c = +siren[8 - i];
    if (i % 2 === 1) { c *= 2; if (c > 9) c -= 9; }
    s += c;
  }
  return s % 10 === 0;
}

const euros = (c) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const fr = (iso) => iso.split("-").reverse().join("/");

/**
 * Vérifie un FEC.
 * @param {Uint8Array|ArrayBuffer|string} contenu
 * @param {{ nomFichier?: string, maxAnomaliesParControle?: number }} [options]
 */
export function verifierFEC(contenu, options = {}) {
  const max = options.maxAnomaliesParControle ?? 50;
  const anomalies = [];
  const compte = new Map();
  /** @param {"anomalie"|"a-verifier"} niveau */
  const signaler = (niveau, code, message, regle, ligne) => {
    const n = (compte.get(code) || 0) + 1;
    compte.set(code, n);
    if (n <= max) anomalies.push({ niveau, code, message, regle, ...(ligne ? { ligne } : {}) });
  };

  const { texte, encodage, bom } = decoder(contenu);
  const infos = { encodage, bom, finDeLigne: /\r\n/.test(texte) ? "CR+LF" : /\n/.test(texte) ? "LF" : "aucune", separateur: null, variante: null, nomFichier: options.nomFichier ?? null };

  /* Nom du fichier */
  let cloture = null;
  if (options.nomFichier) {
    const nom = lireNom(options.nomFichier);
    if (!nom) signaler("anomalie", "nom", `Le nom « ${options.nomFichier} » ne suit pas la forme SirenFECAAAAMMJJ (SIREN sur 9 chiffres, « FEC », date de clôture).`, REGLE.nom);
    else {
      if (!nom.cloture) signaler("anomalie", "nom-date", "La date du nom du fichier n'est pas une date valide (AAAAMMJJ).", REGLE.nom);
      if (!sirenValide(nom.siren)) signaler("a-verifier", "nom-siren", `Le SIREN ${nom.siren} du nom du fichier a une clé de contrôle invalide.`, REGLE.nom);
      if (!nom.majuscules) signaler("a-verifier", "nom-casse", "« FEC » s'écrit en majuscules dans le nom du fichier.", REGLE.nom);
      cloture = nom.cloture;
      infos.siren = nom.siren;
      infos.cloture = nom.cloture;
    }
  }

  /* Lignes et séparateur */
  const lignes = texte.split(/\r\n|\n|\r/);
  while (lignes.length && lignes[lignes.length - 1] === "") lignes.pop();
  if (!lignes.length) {
    signaler("anomalie", "vide", "Le fichier est vide.", REGLE.format);
    return resultat();
  }
  const entete = lignes[0];
  const sep = entete.includes("\t") ? "\t" : entete.includes("|") ? "|" : null;
  if (!sep) {
    signaler("anomalie", "separateur", `La première ligne n'est séparée ni par des tabulations ni par « | »${entete.includes(";") ? " (le point-virgule n'est pas admis)" : ""}.`, REGLE.format);
    return resultat();
  }
  if (entete.includes("\t") && entete.includes("|")) signaler("a-verifier", "separateur-mixte", "L'en-tête contient à la fois des tabulations et des « | » : un seul séparateur est attendu.", REGLE.format);
  infos.separateur = sep === "\t" ? "tabulation" : "barre verticale";

  /* En-tête */
  const noms = entete.split(sep).map((c) => c.trim());
  const attendu = noms.includes("Montant") || noms.includes("Sens") ? CHAMPS_FEC_SENS : CHAMPS_FEC;
  infos.variante = attendu === CHAMPS_FEC_SENS ? "Montant et Sens" : "Débit et Crédit";
  const base = noms.slice(0, 18);
  const egalStrict = attendu.every((c, i) => base[i] === c);
  const egalCasse = attendu.every((c, i) => (base[i] || "").toLowerCase() === c.toLowerCase());
  if (!egalCasse) {
    const manquants = attendu.filter((c) => !noms.some((n) => n.toLowerCase() === c.toLowerCase()));
    signaler("anomalie", "entete", manquants.length
      ? `Champs absents de l'en-tête : ${manquants.join(", ")}.`
      : `Les 18 champs sont présents mais pas dans l'ordre : ${attendu.join(", ")}.`, REGLE.champs, 1);
    if (manquants.length) return resultat();
  } else if (!egalStrict) {
    signaler("a-verifier", "entete-casse", "Les noms des champs ne sont pas écrits exactement comme dans le texte (majuscules et minuscules).", REGLE.entete, 1);
  }
  const supplementaires = noms.slice(18);
  const inconnus = supplementaires.filter((n) => !CHAMPS_TRESORERIE.some((c) => c.toLowerCase() === n.toLowerCase()));
  if (inconnus.length) signaler("a-verifier", "entete-extra", `Champs en plus des 18 prévus : ${inconnus.join(", ")}.`, REGLE.champs, 1);

  /* Index des colonnes, par nom (casse ignorée) */
  const col = {};
  noms.forEach((n, i) => { col[n.toLowerCase()] = i; });
  const idx = (c) => col[c.toLowerCase()];

  /* Lecture ligne à ligne */
  const ecritures = [];
  let courante = null;
  const numsVus = new Map();
  const parJournal = new Map();
  let totalDebit = 0, totalCredit = 0, nbLignes = 0;
  let dateMin = null, dateMax = null;
  const journaux = new Set();

  for (let i = 1; i < lignes.length; i++) {
    const n = i + 1;
    const brut = lignes[i];
    if (brut.trim() === "") { signaler("a-verifier", "ligne-vide", "Ligne vide au milieu du fichier.", REGLE.format, n); continue; }
    const v = brut.split(sep);
    if (v.length !== noms.length) {
      signaler("anomalie", "nb-champs", `${v.length} champs au lieu de ${noms.length} (un « ${sep === "\t" ? "tabulation" : "|"} » dans un libellé ?).`, REGLE.format, n);
      continue;
    }
    nbLignes++;
    const get = (c) => (v[idx(c)] ?? "");

    for (const c of OBLIGATOIRES) if (get(c).trim() === "") signaler("anomalie", `vide-${c}`, `${c} est vide.`, REGLE.champs, n);
    for (const c of ["CompAuxNum", "CompAuxLib", "EcritureLet", "DateLet", "Montantdevise", "Idevise"]) {
      const x = get(c);
      if (x !== "" && x.trim() === "") signaler("a-verifier", "espaces", `${c} contient des espaces au lieu d'être vide.`, REGLE.vide, n);
      else if (x.trim() === "0" && c !== "Montantdevise") signaler("a-verifier", "zero", `${c} vaut « 0 » : une valeur absente se laisse vide.`, REGLE.vide, n);
    }

    const dates = {};
    for (const c of ["EcritureDate", "PieceDate", "ValidDate", "DateLet"]) {
      const x = get(c).trim();
      if (x === "") continue;
      const d = lireDate(x);
      if (!d) signaler("anomalie", "date", `${c} « ${x} » n'est pas une date AAAAMMJJ valide.`, REGLE.date, n);
      dates[c] = d;
    }
    const dEcr = dates.EcritureDate;
    if (dEcr) {
      if (!dateMin || dEcr < dateMin) dateMin = dEcr;
      if (!dateMax || dEcr > dateMax) dateMax = dEcr;
      if (cloture && dEcr > cloture) signaler("anomalie", "apres-cloture", `EcritureDate ${fr(dEcr)} est après la clôture du ${fr(cloture)} (nom du fichier).`, REGLE.nom, n);
    }

    /* Montants */
    let debit = 0, credit = 0;
    if (infos.variante === "Débit et Crédit") {
      const d = lireMontant(get("Debit")), c = lireMontant(get("Credit"));
      for (const [nom, r] of [["Debit", d], ["Credit", c]]) {
        if (r.centimes === null) signaler("anomalie", "montant", `${nom} « ${get(nom)} » n'est pas un montant lisible (virgule décimale, sans séparateur de milliers).`, REGLE.montant, n);
        else if (r.ecart === "point") signaler("a-verifier", "montant-point", `${nom} « ${get(nom)} » utilise un point : la virgule est le séparateur décimal attendu.`, REGLE.montant, n);
        else if (r.ecart === "vide") signaler("anomalie", "montant-vide", `${nom} est vide : le côté non affecté vaut zéro.`, REGLE.montant, n);
      }
      debit = d.centimes ?? 0; credit = c.centimes ?? 0;
      if (debit !== 0 && credit !== 0) signaler("a-verifier", "deux-cotes", "La ligne porte un montant au débit et au crédit.", REGLE.montant, n);
    } else {
      const m = lireMontant(get("Montant"));
      const s = get("Sens").trim().toUpperCase();
      if (m.centimes === null || m.ecart === "vide") signaler("anomalie", "montant", `Montant « ${get("Montant")} » n'est pas lisible.`, REGLE.montant, n);
      else if (m.ecart === "point") signaler("a-verifier", "montant-point", `Montant « ${get("Montant")} » utilise un point au lieu de la virgule.`, REGLE.montant, n);
      if (!["D", "C", "+1", "-1"].includes(s)) signaler("anomalie", "sens", `Sens « ${get("Sens")} » : D, C, +1 ou -1 attendu.`, REGLE.sens, n);
      const cts = m.centimes ?? 0;
      if (s === "D" || s === "+1") debit = cts; else credit = cts;
    }
    totalDebit += debit; totalCredit += credit;

    /* Paires de champs */
    if ((get("CompAuxNum").trim() === "") !== (get("CompAuxLib").trim() === "")) signaler("a-verifier", "aux", "CompAuxNum et CompAuxLib vont ensemble : l'un est rempli, l'autre vide.", REGLE.aux, n);
    if ((get("EcritureLet").trim() === "") !== (get("DateLet").trim() === "")) signaler("a-verifier", "lettrage", "EcritureLet et DateLet vont ensemble : l'un est rempli, l'autre vide.", REGLE.lettrage, n);
    const md = get("Montantdevise").trim(), dv = get("Idevise").trim();
    if (md !== "" && md !== "0" && lireMontant(md).centimes !== 0 && dv === "") signaler("a-verifier", "devise", "Montantdevise est rempli sans Idevise.", REGLE.devise, n);
    if (dv !== "" && md === "") signaler("a-verifier", "devise", "Idevise est rempli sans Montantdevise.", REGLE.devise, n);
    if (/centralisation/i.test(get("EcritureLib"))) signaler("a-verifier", "centralisation", "Libellé « centralisation » : les écritures de centralisation n'ont pas leur place dans le FEC.", REGLE.centralisation, n);

    /* Regroupement en écritures (lignes contiguës de même journal et numéro) */
    const journal = get("JournalCode").trim();
    const num = get("EcritureNum").trim();
    journaux.add(journal);
    if (!courante || courante.num !== num || courante.journal !== journal) {
      const cle = `${journal}\u0000${num}`;
      if (numsVus.has(cle)) signaler("a-verifier", "eclatee", `L'écriture ${num} (journal ${journal}) reprend après d'autres écritures : ses lignes devraient se suivre.`, REGLE.numero, n);
      courante = { journal, num, ligne: n, debit: 0, credit: 0, nb: 0, date: dEcr, valid: dates.ValidDate, lib: get("EcritureLib"), dates: new Set() };
      numsVus.set(cle, courante);
      ecritures.push(courante);
      if (!parJournal.has(journal)) parJournal.set(journal, []);
      parJournal.get(journal).push(courante);
    }
    courante.debit += debit; courante.credit += credit; courante.nb++;
    if (dEcr) courante.dates.add(dEcr);
    if (dates.ValidDate && courante.valid && dates.ValidDate !== courante.valid) courante.validMultiple = true;
  }

  /* Contrôles par écriture */
  for (const e of ecritures) {
    if (e.debit !== e.credit) signaler("anomalie", "desequilibre", `Écriture ${e.num} (journal ${e.journal}) déséquilibrée : débit ${euros(e.debit)}, crédit ${euros(e.credit)}.`, REGLE.equilibre, e.ligne);
    if (e.nb < 2) signaler("a-verifier", "une-ligne", `Écriture ${e.num} (journal ${e.journal}) n'a qu'une ligne.`, REGLE.equilibre, e.ligne);
    if (e.dates.size > 1) signaler("a-verifier", "dates-multiples", `Écriture ${e.num} porte plusieurs EcritureDate.`, REGLE.numero, e.ligne);
    if (e.validMultiple) signaler("a-verifier", "valid-multiples", `Écriture ${e.num} porte plusieurs ValidDate.`, REGLE.chrono, e.ligne);
  }

  /* Numérotation : unique sur le fichier, ou propre à chaque journal (à signaler dans le descriptif, § 100) */
  const memeNumDansPlusieursJournaux = (() => {
    const j = new Map();
    for (const e of ecritures) { if (j.has(e.num) && j.get(e.num) !== e.journal) return true; j.set(e.num, e.journal); }
    return false;
  })();
  infos.numerotation = memeNumDansPlusieursJournaux ? "par journal" : "unique";
  if (memeNumDansPlusieursJournaux) signaler("a-verifier", "num-par-journal", "La numérotation repart dans chaque journal : c'est admis à condition de l'indiquer dans le descriptif du fichier.", REGLE.numero);
  const suites = memeNumDansPlusieursJournaux ? [...parJournal.values()] : [ecritures];
  for (const suite of suites) {
    const vus = new Set();
    let precedent = null;
    for (const e of suite) {
      const m = /(\d+)$/.exec(e.num);
      if (vus.has(e.num)) signaler("anomalie", "num-doublon", `Numéro ${e.num} utilisé par deux écritures${memeNumDansPlusieursJournaux ? ` du journal ${e.journal}` : ""}.`, REGLE.numero, e.ligne);
      vus.add(e.num);
      if (!m) { signaler("a-verifier", "num-format", `EcritureNum « ${e.num} » ne se termine pas par un nombre : la continuité ne peut pas être contrôlée.`, REGLE.numero, e.ligne); precedent = null; continue; }
      const k = Number(m[1]);
      if (precedent !== null) {
        if (k < precedent) signaler("anomalie", "num-inversion", `Numéro ${e.num} après ${precedent} : la numérotation recule.`, REGLE.numero, e.ligne);
        else if (k > precedent + 1) signaler("anomalie", "num-trou", `Rupture de numérotation : ${k - precedent - 1} numéro(s) manquant(s) avant ${e.num}.`, REGLE.numero, e.ligne);
      }
      precedent = k;
    }
  }

  /* Ordre chronologique de validation ; seuls les à-nouveaux en tête peuvent précéder */
  let enTete = true;
  let maxValid = null;
  for (const e of ecritures) {
    const an = /^(AN|RAN|ANOUV|A-NOUVEAU|OUV)/i.test(e.journal) || /(à|a)[ -]?nouveaux?|report à nouveau|ouverture/i.test(e.lib);
    if (!an) enTete = false;
    else if (!enTete) signaler("a-verifier", "anouveaux-place", `Écriture d'à-nouveaux ${e.num} après des écritures de l'exercice : elle devrait porter les premiers numéros.`, REGLE.anouveaux, e.ligne);
    if (!e.valid) continue;
    if (an && enTete) continue;
    if (maxValid && e.valid < maxValid) signaler("anomalie", "chrono", `Écriture ${e.num} validée le ${fr(e.valid)}, après une écriture validée le ${fr(maxValid)} : le fichier doit suivre l'ordre de validation.`, REGLE.chrono, e.ligne);
    if (!maxValid || e.valid > maxValid) maxValid = e.valid;
  }

  if (totalDebit !== totalCredit) signaler("anomalie", "desequilibre-global", `Fichier déséquilibré : total débit ${euros(totalDebit)}, total crédit ${euros(totalCredit)}.`, REGLE.equilibre);
  if (cloture && dateMin) {
    const d = new Date(cloture + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - 24);
    if (dateMin <= d.toISOString().slice(0, 10)) signaler("a-verifier", "exercice-long", `Les écritures commencent le ${fr(dateMin)}, plus de 24 mois avant la clôture : un fichier par exercice.`, REGLE.nom);
  }

  Object.assign(infos, { nbLignes, nbEcritures: ecritures.length, journaux: [...journaux].sort(), periode: dateMin ? { du: dateMin, au: dateMax } : null, totalDebit, totalCredit });
  return resultat();

  function resultat() {
    const tronques = [...compte].filter(([, n]) => n > max).map(([code, n]) => ({ code, total: n }));
    const nbAnomalies = [...compte].reduce((s, [code, n]) => s + (anomalies.find((a) => a.code === code)?.niveau === "anomalie" ? n : 0), 0);
    return { conforme: nbAnomalies === 0, nbAnomalies, nbAVerifier: [...compte.values()].reduce((s, n) => s + n, 0) - nbAnomalies, anomalies, tronques, infos };
  }
}
