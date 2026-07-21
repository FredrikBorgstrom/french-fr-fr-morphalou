import { expect, test } from "bun:test";
import { extractMorphalou } from "./extract-morphalou.js";

const header =
  "GRAPHIE;ID;CATÉGORIE;SOUS CATÉGORIE;LOCUTION;GENRE;AUTRES LEMMES LIÉS;PHONÉTIQUE;ORIGINES;GRAPHIE;ID;NOMBRE;MODE;GENRE;TEMPS;PERSONNE;PHONÉTIQUE;ORIGINES";
const fixture = `${header}
manger;1;Verbe;;;-;;;morphalou;mangeons;2;plural;indicative;-;present;firstPerson;;morphalou
heureux;2;Adjectif qualificatif;;;masculine;;;morphalou;heureuses;3;plural;-;feminine;-;-;;morphalou
M;3;Nom commun;abréviation;;masculine;;;morphalou;M;4;singular;-;-;-;-;;morphalou
tjs;4;Adverbe;;;-;variante du lemme #1 "toujours";;morphalou;tjs;5;-;-;-;-;-;;morphalou
Paris;5;Nom commun;;;masculine;;;morphalou;Paris;6;singular;-;-;-;-;;morphalou
`;

test("keeps grammatical forms while rejecting abbreviations, variants, and capitalized forms", () => {
  const result = extractMorphalou(fixture, new Set(["heureuses"]));

  expect(result.words).toEqual(["mangeons"]);
  expect(result.rejected.abbreviation).toBe(1);
  expect(result.rejected.variant).toBe(1);
  expect(result.rejected.uppercase).toBe(1);
  expect(result.rejected.denylisted).toBe(1);
});

test("rejects unmarked code-like forms while retaining lexical exceptions and interjections", () => {
  const source = `${header}
pcq;1;Conjonction;subordination;;-;;;lefff;pcq;1;-;-;-;-;-;;lefff
brr;2;Interjection;;;-;;;morphalou;brr;2;-;-;-;-;-;;morphalou
crwth;3;Nom commun;;;masculine;;;dicollecte;crwth;3;singular;-;-;-;-;;dicollecte
;;;;;;;;;crwths;4;plural;-;-;-;-;;dicollecte
`;
  const result = extractMorphalou(source);

  expect(result.words).toEqual(["brr", "crwth", "crwths"]);
  expect(result.rejected.codeLike).toBe(1);
});

test("rejects SI symbol families without removing spelled units", () => {
  const prefixes = [
    "",
    "Y",
    "Z",
    "E",
    "P",
    "T",
    "G",
    "M",
    "k",
    "h",
    "da",
    "d",
    "c",
    "m",
    "µ",
    "n",
    "p",
    "f",
    "a",
    "z",
    "y",
  ];
  const symbolRows = prefixes.map((prefix, index) => {
    const lemma =
      index === 0 ? "cd;10;Nom commun;;;feminine;;;dicollecte" : ";;;;;;;;";
    return `${lemma};${prefix}cd;${100 + index};invariable;-;-;-;-;;dicollecte`;
  });
  const source = `${header}
${symbolRows.join("\n")}
pcd;11;Nom commun;;;masculine;;;morphalou;pcd;200;singular;-;-;-;-;;morphalou
hertz;12;Nom commun;;;masculine;;;morphalou;hertz;201;invariable;-;-;-;-;;morphalou
`;
  const result = extractMorphalou(source);

  expect(result.words).toEqual(["hertz"]);
  expect(result.unitSymbolLemmas).toEqual(["cd"]);
  expect(result.rejected.unitSymbol).toBe(prefixes.length);
  expect(result.rejected.codeLike).toBe(1);
});

test("keeps lexical forms alongside a unit-symbol family", () => {
  const prefixes = [
    "Y",
    "Z",
    "E",
    "P",
    "T",
    "G",
    "M",
    "k",
    "h",
    "da",
    "d",
    "c",
    "m",
    "µ",
    "n",
    "p",
    "f",
    "a",
    "z",
    "y",
  ];
  const symbolRows = prefixes.map(
    (prefix, index) =>
      `;;;;;;;;;${prefix}cal;${300 + index};invariable;-;-;-;-;;dicollecte`,
  );
  const source = `${header}
cal;20;Nom commun;;;masculine;;;dicollecte;cal;298;singular;-;-;-;-;;dicollecte
;;;;;;;;;cals;299;plural;-;-;-;-;;dicollecte
${symbolRows.join("\n")}
`;
  const result = extractMorphalou(source);

  expect(result.words).toEqual(["cal", "cals"]);
  expect(result.unitSymbolLemmas).toEqual(["cal"]);
  expect(result.rejected.unitSymbol).toBe(prefixes.length);
});

test("keeps real lowercase words that can also be names", () => {
  const source = `${header}
tel;1;Pronom;indéfini;;-;;;morphalou;tel;1;singular;-;-;-;-;;morphalou
damas;2;Nom commun;;;masculine;;;morphalou;damas;2;invariable;-;-;-;-;;morphalou
olivier;3;Nom commun;;;masculine;;;morphalou;olivier;3;singular;-;-;-;-;;morphalou
caler;4;Verbe;;;-;;;morphalou;calais;4;singular;indicative;-;imperfect;firstPerson;;morphalou
`;
  const result = extractMorphalou(source);

  expect(result.words).toEqual(["calais", "damas", "olivier", "tel"]);
});
