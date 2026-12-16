# Vérificateur FEC : contrôlez votre fichier des écritures comptables

<p align="center"><img src="docs/banniere.png" alt="Vérificateur FEC gratuit et open source : contrôle du fichier des écritures comptables (article A47 A-1 du LPF)" width="100%"></p>

Vérificateur FEC gratuit et open source. Il relit votre **fichier des écritures comptables (FEC)** comme le ferait l'administration lors d'un contrôle fiscal : nom du fichier, 18 champs, dates, montants, équilibre de chaque écriture, numérotation continue et ordre de validation. Chaque anomalie cite la règle qu'elle enfreint : article A47 A-1 du Livre des procédures fiscales ou paragraphe du BOFiP BOI-CF-IOR-60-40-20.

- **Rien n'est envoyé** : le fichier est lu sur votre machine, ou dans votre navigateur.
- **Aucune dépendance**, même code pour Node.js et le navigateur.
- **Rapide** : 300 000 lignes en moins d'une seconde.

> Fait par [Lebak, la compta qui a du métier](https://lebak.fr). **Sans rien installer** : [vérifiez votre FEC en ligne](https://lebak.fr/verificateur-fec/), dans votre navigateur. Pour voir ce que contient votre FEC (chiffre d'affaires, délais de paiement, points qu'un contrôleur relèverait), essayez le [diagnostic FEC gratuit](https://lebak.fr/diagnostic-fec/).

## Vérifier un FEC en une commande

```sh
npx verificateur-fec 123456789FEC20251231.txt
```

```
123456789FEC20251231.txt
  5 lignes, 3 écritures, 3 journaux, du 05/01/2025 au 15/01/2026
  Séparateur : barre verticale · Encodage : UTF-8 · Montants : Débit et Crédit · Numérotation : unique
  ✘ 5 anomalie(s), 3 point(s) à vérifier.
  ✘ ligne 6 : EcritureDate 15/01/2026 est après la clôture du 31/12/2025 (nom du fichier).
  ✘ ligne 2 : Écriture 1 (journal VT) déséquilibrée : débit 1 200,00 €, crédit 1 000,00 €.
  ✘ ligne 4 : Rupture de numérotation : 1 numéro(s) manquant(s) avant 3.
  ✘ ligne 4 : Écriture 3 validée le 08/01/2025, après une écriture validée le 12/01/2025 : le fichier doit suivre l'ordre de validation.
  ...
```

Options : `--json` pour un résultat complet en JSON. Code de sortie `0` si le fichier est conforme, `1` s'il reste une anomalie, `2` s'il ne peut pas être lu. Vous pouvez donc l'utiliser dans une chaîne d'intégration continue.

Deux fichiers fictifs sont fournis pour essayer : [`exemples/100000009FEC20251231.txt`](exemples/100000009FEC20251231.txt) (conforme) et [`exemples/100000009FEC20251231-avec-erreurs.txt`](exemples/100000009FEC20251231-avec-erreurs.txt).

## Dans votre code (Node.js ou navigateur)

```js
import { verifierFEC } from "verificateur-fec";

const resultat = verifierFEC(contenu, { nomFichier: "123456789FEC20251231.txt" });
// contenu : string, Uint8Array ou ArrayBuffer (UTF-8 ou ISO 8859-15 détecté seul)

resultat.conforme;     // true s'il n'y a aucune anomalie
resultat.anomalies;    // [{ niveau: "anomalie" | "a-verifier", code, message, regle, ligne }]
resultat.infos;        // séparateur, encodage, période, journaux, totaux, nombre d'écritures
```

Les montants sont lus en centimes entiers : l'équilibre est exact, sans erreur d'arrondi.

## Ce que le vérificateur contrôle

| Contrôle | Règle |
|---|---|
| Nom `SirenFECAAAAMMJJ` (SIREN valide, date de clôture) | A47 A-1 du LPF, IX |
| Séparateur tabulation ou `\|` (le point-virgule est refusé) | A47 A-1 du LPF, I |
| En-tête : les 18 champs, dans l'ordre, avec leur nom exact | A47 A-1, VII et VIII ; BOI-CF-IOR-60-40-20 § 10 |
| Variante `Montant` + `Sens` (D/C ou +1/-1) | BOI-CF-IOR-60-40-20 § 220 à 230 |
| Champs des comptabilités de trésorerie (DateRglt, ModeRglt, NatOp, IdClient) | BOI-CF-IOR-60-40-20 § 280 à 310 |
| Champs obligatoires remplis sur chaque ligne, ValidDate compris | A47 A-1, VII |
| Valeur absente laissée vide, ni « 0 » ni espaces | BOI-CF-IOR-60-40-20 § 70 |
| Dates AAAAMMJJ valides, aucune écriture après la clôture | A47 A-1, I |
| Montants à virgule décimale, sans séparateur de milliers | BOI-CF-IOR-60-40-20 § 210 |
| Chaque écriture équilibrée, fichier équilibré | Partie double ; BOI-CF-IOR-60-40-20 § 100 |
| Numérotation continue : ni trou, ni doublon, ni retour en arrière | BOI-CF-IOR-60-40-20 § 40 et 100 |
| Numérotation propre à chaque journal détectée (à indiquer dans le descriptif) | BOI-CF-IOR-60-40-20 § 100 |
| Écritures classées par ordre chronologique de validation | A47 A-1 du LPF |
| À-nouveaux en tête, avec les premiers numéros | BOI-CF-IOR-60-40-20 § 100 et 110 |
| CompAuxNum/CompAuxLib, EcritureLet/DateLet, Montantdevise/Idevise remplis ensemble | BOI-CF-IOR-60-40-20 § 160 à 270 |
| Écritures de centralisation repérées | BOI-CF-IOR-60-40-20 § 60 |

Deux niveaux : une **anomalie** est un écart à une règle écrite, qu'un vérificateur relèverait ; un **point à vérifier** est un usage à corriger ou à expliquer dans le descriptif qui accompagne le fichier.

## Ce qu'il ne fait pas

Il contrôle la **forme** du fichier, pas le bien-fondé des écritures : il ne dit pas si une charge est déductible ou si un compte est le bon. Il ne remplace pas l'outil officiel Test Compta Demat de la DGFiP, ni l'avis de votre expert-comptable. Le format XML (fichier au format XSD) n'est pas encore lu.

## Questions fréquentes

**Qu'est-ce qu'un FEC ?**
Le fichier des écritures comptables regroupe toutes les écritures d'un exercice, une ligne par mouvement. Toute entreprise qui tient sa comptabilité avec un logiciel doit pouvoir le remettre dès le début d'un contrôle fiscal (article L47 A du LPF).

**Comment doit s'appeler le fichier ?**
SIREN sur 9 chiffres, puis « FEC », puis la date de clôture de l'exercice au format AAAAMMJJ, par exemple `123456789FEC20251231.txt`.

**Mon logiciel numérote les écritures par journal : est-ce un problème ?**
Non, c'est admis, à condition de l'indiquer dans le descriptif remis avec le fichier. Le vérificateur le détecte et contrôle alors la continuité journal par journal.

**Pourquoi l'ordre de validation compte-t-il ?**
Le texte demande que les écritures soient classées dans l'ordre chronologique de leur validation. Une écriture validée avant la précédente fait apparaître une « anomalie de chronologie » dans les outils de contrôle.

**Mes données partent-elles quelque part ?**
Non. Le vérificateur ne fait aucun appel réseau.

## English

Free, open-source checker for the French **FEC** (*fichier des écritures comptables*), the accounting entries file that French companies must hand over in a tax audit (article A47 A-1 of the *Livre des procédures fiscales*). It checks file name, the 18 fields, dates, amounts, balance of every entry, continuous numbering and validation order, and cites the rule behind each finding. No dependencies; runs in Node.js and in the browser; nothing is uploaded. Usage: `npx verificateur-fec <file>`.

## Contribuer

Un cas mal jugé ? Ouvrez une [issue](https://github.com/baptistekabel/verificateur-fec/issues) avec un extrait **anonymisé** du fichier (montants et libellés fictifs) et la règle concernée.

## Voir aussi

[verificateur-facturx](https://github.com/baptistekabel/verificateur-facturx) : le même principe pour les factures électroniques Factur-X (extraction du XML, règles EN 16931).

## Licence

MIT. Fait par [Lebak, la compta qui a du métier](https://lebak.fr) : comptabilité en ligne pour les TPE, les indépendants et les cabinets.
