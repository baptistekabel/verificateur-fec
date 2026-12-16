#!/usr/bin/env node
/**
 * verificateur-fec <fichier> [autres fichiers] [--json]
 * Code de sortie : 0 si conforme, 1 s'il reste une anomalie, 2 si le fichier ne peut pas être lu.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { verifierFEC } from "./verifier.js";

const args = process.argv.slice(2);
const json = args.includes("--json");
const fichiers = args.filter((a) => !a.startsWith("--"));

if (!fichiers.length || args.includes("--help") || args.includes("-h")) {
  console.log(`Vérificateur FEC : contrôle un fichier des écritures comptables (article A47 A-1 du LPF).

Usage : verificateur-fec <fichier> [autres fichiers] [--json]

  --json   résultat complet au format JSON

Le fichier est lu sur votre machine : rien n'est envoyé.
Version en ligne, sans installation : https://lebak.fr/verificateur-fec/`);
  process.exit(fichiers.length ? 0 : 2);
}

let code = 0;
const sorties = [];
for (const f of fichiers) {
  let contenu;
  try { contenu = readFileSync(f); } catch (e) { console.error(`Impossible de lire ${f} : ${e.message}`); code = 2; continue; }
  const r = verifierFEC(contenu, { nomFichier: basename(f) });
  if (!r.conforme && code === 0) code = 1;
  if (json) { sorties.push({ fichier: f, ...r }); continue; }

  const i = r.infos;
  const eur = (c) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2 }) + " €";
  console.log(`\n${basename(f)}`);
  console.log(`  ${i.nbLignes ?? 0} lignes, ${i.nbEcritures ?? 0} écritures, ${i.journaux?.length ?? 0} journaux${i.periode ? `, du ${i.periode.du.split("-").reverse().join("/")} au ${i.periode.au.split("-").reverse().join("/")}` : ""}`);
  console.log(`  Séparateur : ${i.separateur ?? "?"} · Encodage : ${i.encodage} · Montants : ${i.variante ?? "?"} · Numérotation : ${i.numerotation ?? "?"}`);
  if (i.totalDebit !== undefined) console.log(`  Total débit ${eur(i.totalDebit)} · total crédit ${eur(i.totalCredit)}`);
  console.log(r.conforme
    ? `  ✔ Aucune anomalie de forme${r.nbAVerifier ? `, ${r.nbAVerifier} point(s) à vérifier` : ""}.`
    : `  ✘ ${r.nbAnomalies} anomalie(s), ${r.nbAVerifier} point(s) à vérifier.`);
  for (const a of r.anomalies) console.log(`  ${a.niveau === "anomalie" ? "✘" : "•"} ${a.ligne ? `ligne ${a.ligne} : ` : ""}${a.message}\n      ${a.regle}`);
  for (const t of r.tronques) console.log(`  … « ${t.code} » : ${t.total} cas en tout, les premiers seulement sont listés.`);
}
if (json) console.log(JSON.stringify(sorties.length === 1 ? sorties[0] : sorties, null, 2));
else console.log("\nContrôle de forme seulement : il ne juge pas le bien-fondé des écritures.\nFait par Lebak, la compta qui a du métier : https://lebak.fr");
process.exit(code);
