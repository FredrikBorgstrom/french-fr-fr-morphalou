import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { extractMorphalou, reviewedSourceOverrides } from "./extract-morphalou.js";

const header =
  "GRAPHIE;ID;CATÉGORIE;SOUS CATÉGORIE;LOCUTION;GENRE;AUTRES LEMMES LIÉS;PHONÉTIQUE;ORIGINES;GRAPHIE;ID;NOMBRE;MODE;GENRE;TEMPS;PERSONNE;PHONÉTIQUE;ORIGINES";
const fixture = `${header}
manger;1;Verbe;;;-;;;morphalou;mangeons;2;plural;indicative;-;present;firstPerson;;morphalou
heureux;2;Adjectif qualificatif;;;masculine;;;morphalou;heureuses;3;plural;-;feminine;-;-;;morphalou
M;3;Nom commun;abréviation;;masculine;;;morphalou;M;4;singular;-;-;-;-;;morphalou
tjs;4;Adverbe;;;-;variante du lemme #1 "toujours";;morphalou;tjs;5;-;-;-;-;-;;morphalou
Paris;5;Nom commun;;;masculine;;;morphalou;Paris;6;singular;-;-;-;-;;morphalou
`;

test("does not count the Morphalou section heading as a source form", () => {
  const result = extractMorphalou(`LEMME;;;;;;;;;FLEXION;;;;;;;;\n${fixture}`);
  expect(result.sourceForms).toBe(5);
  expect(result.rejected.uppercase).toBe(1);
});

test("enforces reviewed exclusions while keeping lexical homonyms and spoken short forms", () => {
  const reviews = JSON.parse(readFileSync(new URL("./reviewed-words.json", import.meta.url), "utf8"));
  const excluded = reviews.entries.filter((entry: { decision: string }) => entry.decision === "exclude")
    .flatMap((entry: { words: string[] }) => entry.words);
  const protectedWords = ["cad", "cads", "que", "beau", "belle", "cadeaux", "idem", "ibidem", "hertz", "hon", "sept", "append", "paris", "olivier", "mi-temps", "demi-bas", "invisible", "alu", "télé", "resto", "médoc", "max", "tep", "cobol", "laser", "radar", "min", "ips", "ud", "néol", "courriel", "pouce", "énarque", "tva", "gif", "jpeg", "prolog"];
  const denylist = new Set(readFileSync(new URL("./denylist.txt", import.meta.url), "utf8")
    .split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#")));
  const source = `${header}\n${[...excluded, ...protectedWords].map((word, index) =>
    `${word};${index};Nom commun;;;masculine;;;dicollecte;${word};${index};singular;-;-;-;-;;dicollecte`).join("\n")}\n`;
  const result = extractMorphalou(source, denylist);
  for (const word of excluded) expect(result.words).not.toContain(word);
  for (const word of protectedWords) expect(result.words).toContain(word);
  expect(result.rejected.denylisted).toBe(excluded.length);
});

test("accepts reviewed spoken initialisms without accepting symbols, names, or invented plurals", () => {
  const reviews = JSON.parse(readFileSync(new URL("./reviewed-words.json", import.meta.url), "utf8"));
  const overrides = reviewedSourceOverrides(reviews);
  const source = `${header}
CD;1;Nom commun;abréviation;;masculine;variante du lemme compact disk;;dela;CD;1;invariable;-;-;-;-;;dela
;;;;;;;;;CDs;2;plural;-;-;-;-;;dela
BD;2;Nom commun;abréviation;;feminine;;;dicollecte;BD;3;invariable;-;-;-;-;;dicollecte
DVD;3;Nom commun;abréviation;;masculine;;;dicollecte;DVD;4;invariable;-;-;-;-;;dicollecte
HLM;4;Nom commun;;;invariable;;;dicollecte;HLM;5;invariable;-;-;-;-;;dicollecte
TV;5;Nom commun;;;feminine;;;dicollecte;TV;6;invariable;-;-;-;-;;dicollecte
VTT;6;Nom commun;;;masculine;;;dicollecte;VTT;7;invariable;-;-;-;-;;dicollecte
Paris;7;Nom commun;;;masculine;;;dicollecte;Paris;8;singular;-;-;-;-;;dicollecte
boulevard;8;Nom commun;;;masculine;;;lefff;bd;9;invariable;-;-;-;-;;lefff
lm;9;Nom commun;;;masculine;;;dicollecte;hlm;10;invariable;-;-;-;-;;dicollecte
`;
  expect(extractMorphalou(source, new Set(), overrides).words).toEqual(["bd", "cd", "dvd", "hlm", "tv", "vtt"]);
  expect(extractMorphalou(source, new Set(["cd"]), overrides).words).not.toContain("cd");
  expect(extractMorphalou(`${header}\nboulevard;8;Nom commun;;;masculine;;;lefff;bd;9;invariable;-;-;-;-;;lefff`, new Set(), overrides).words).toEqual([]);
  expect(() => reviewedSourceOverrides({entries: [{words: ["cd"], decision: "exclude", sourceLemmas: ["CD"]}]})).toThrow();
});

test("keeps grammatical forms while rejecting abbreviations, variants, and capitalized forms", () => {
  const result = extractMorphalou(fixture, new Set(["heureuses"]));

  expect(result.words).toEqual(["mangeons"]);
  expect(result.rejected.abbreviation).toBe(1);
  expect(result.rejected.variant).toBe(1);
  expect(result.rejected.uppercase).toBe(1);
  expect(result.rejected.denylisted).toBe(1);
});

test("rejects CRWTH and other unmarked consonant-only forms while retaining interjections", () => {
  const source = `${header}
pcq;1;Conjonction;subordination;;-;;;lefff;pcq;1;-;-;-;-;-;;lefff
brr;2;Interjection;;;-;;;morphalou;brr;2;-;-;-;-;-;;morphalou
crwth;3;Nom commun;;;masculine;;;dicollecte;crwth;3;singular;-;-;-;-;;dicollecte
;;;;;;;;;crwths;4;plural;-;-;-;-;;dicollecte
`;
  const result = extractMorphalou(source);

  expect(result.words).toEqual(["brr"]);
  expect(result.rejected.codeLike).toBe(3);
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

  const reviews = JSON.parse(readFileSync(new URL("./reviewed-words.json", import.meta.url), "utf8"));
  const lexicalSource = `${source}\nCD;13;Nom commun;abréviation;;masculine;;;dela;CD;202;invariable;-;-;-;-;;dela\n`;
  const withDisc = extractMorphalou(lexicalSource, new Set(), reviewedSourceOverrides(reviews));
  expect(withDisc.words).toEqual(["cd", "hertz"]);
  expect(withDisc.rejected.unitSymbol).toBe(prefixes.length);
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
