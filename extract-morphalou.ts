import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_PATH =
  process.argv[2] ?? path.join(ROOT_DIR, "input", "Morphalou3.1_CSV.csv");
const OUTPUT_PATH =
  process.argv[3] ??
  path.join(ROOT_DIR, "output", "french_fr_fr_morphalou_strict.txt");
const AUDIT_PATH =
  process.argv[4] ?? path.join(ROOT_DIR, "output", "audit.json");
const DENYLIST_PATH = path.join(ROOT_DIR, "denylist.txt");
const REVIEWS_PATH = path.join(ROOT_DIR, "reviewed-words.json");

const MIN_WORD_LENGTH = 2;
const VALID_FRENCH_WORD =
  /^[a-zàâäéèêëïîôùûüÿçœæ]+(?:[-'][a-zàâäéèêëïîôùûüÿçœæ]+)*$/u;
const FRENCH_VOWEL = /[aeiouyàâäéèêëïîôùûüÿœæ]/u;

// Written unit symbols in Dicollecte were imported as if they were words. A
// unit family contains the bare symbol plus the standard SI-prefixed symbols.
// Requiring at least ten matching forms distinguishes these families from
// spelled-out units such as hertz, kilohertz, and millihertz.
const SI_SYMBOL_PREFIXES = [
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
] as const;
const MIN_SI_SYMBOL_FAMILY_FORMS = 10;

type Lemma = {
  graphie: string;
  category: string;
  subcategory: string;
  locution: string;
  linkedLemmas: string;
  forms: Flexion[];
};

type Flexion = {
  form: string;
  number: string;
};

type SourceOverrides = Map<string, Set<string>>;

export function reviewedSourceOverrides(reviews: {
  entries: { words: string[]; decision: string; sourceLemmas?: string[] }[];
}): SourceOverrides {
  const overrides: SourceOverrides = new Map();
  for (const entry of reviews.entries) {
    if (!entry.sourceLemmas) continue;
    if (entry.decision !== "retain") {
      throw new Error("Source lemma overrides must be reviewed retention decisions");
    }
    for (const word of entry.words) {
      if (!VALID_FRENCH_WORD.test(word) || word !== word.normalize("NFC")
          || [...word].length < MIN_WORD_LENGTH) {
        throw new Error(`Invalid reviewed source word: ${word}`);
      }
      for (const lemma of entry.sourceLemmas) {
        const words = overrides.get(lemma) ?? new Set<string>();
        words.add(word);
        overrides.set(lemma, words);
      }
    }
  }
  return overrides;
}

type RejectionReason =
  | "empty"
  | "uppercase"
  | "abbreviation"
  | "variant"
  | "locution"
  | "unitSymbol"
  | "codeLike"
  | "denylisted"
  | "tooShort"
  | "invalidCharacters";

type ExtractionResult = {
  words: string[];
  rejected: Record<RejectionReason, number>;
  sourceForms: number;
  acceptedSourceForms: number;
  unitSymbolLemmas: string[];
};

function createRejectionCounts(): Record<RejectionReason, number> {
  return {
    empty: 0,
    uppercase: 0,
    abbreviation: 0,
    variant: 0,
    locution: 0,
    unitSymbol: 0,
    codeLike: 0,
    denylisted: 0,
    tooShort: 0,
    invalidCharacters: 0,
  };
}

function parseLemma(columns: string[]): Lemma {
  return {
    graphie: columns[0]?.trim().normalize("NFC") ?? "",
    category: columns[2]?.trim() ?? "",
    subcategory: columns[3]?.trim() ?? "",
    locution: columns[4]?.trim() ?? "",
    linkedLemmas: columns[6]?.trim() ?? "",
    forms: [],
  };
}

function unitSymbolForms(lemma: Lemma): Set<string> {
  if (lemma.category !== "Nom commun") return new Set();

  const possibleSymbols = new Set(
    SI_SYMBOL_PREFIXES.map((prefix) => `${prefix}${lemma.graphie}`),
  );
  const matchingForms = lemma.forms.filter(
    ({ form, number }) => number === "invariable" && possibleSymbols.has(form),
  );
  if (matchingForms.length < MIN_SI_SYMBOL_FAMILY_FORMS) return new Set();
  return new Set(matchingForms.map(({ form }) => form));
}

function isCodeLike(form: string, lemma: Lemma): boolean {
  // Spoken interjections survive the consonant-only filter. CRWTH has no
  // exception: the reviewed game policy explicitly excludes it and its plural.
  if (lemma.category === "Interjection") return false;
  return !FRENCH_VOWEL.test(form.normalize("NFC"));
}

function rejectionReason(
  form: string,
  lemma: Lemma,
  denylist: Set<string>,
  unitSymbols: Set<string>,
  reviewedLexicalForm: boolean,
): RejectionReason | null {
  if (!form) return "empty";
  if (!reviewedLexicalForm && lemma.subcategory.toLocaleLowerCase("fr-FR") === "abréviation")
    return "abbreviation";
  if (
    !reviewedLexicalForm && lemma.linkedLemmas.toLocaleLowerCase("fr-FR").includes("variante du lemme")
  )
    return "variant";
  if (lemma.locution) return "locution";
  if (unitSymbols.has(form)) return "unitSymbol";
  if (!reviewedLexicalForm && form !== form.toLocaleLowerCase("fr-FR")) return "uppercase";

  const word = (reviewedLexicalForm ? form.toLocaleLowerCase("fr-FR") : form).normalize("NFC");
  if ([...word].length < MIN_WORD_LENGTH) return "tooShort";
  if (!VALID_FRENCH_WORD.test(word)) return "invalidCharacters";
  if (denylist.has(word)) return "denylisted";
  if (!reviewedLexicalForm && isCodeLike(word, lemma)) return "codeLike";
  return null;
}

export function extractMorphalou(
  csv: string,
  denylist = new Set<string>(),
  sourceOverrides: SourceOverrides = new Map(),
): ExtractionResult {
  const words = new Set<string>();
  const rejected = createRejectionCounts();
  const lemmas: Lemma[] = [];
  let currentLemma: Lemma | null = null;
  let sourceForms = 0;
  let acceptedSourceForms = 0;

  for (const line of csv.split(/\r?\n/u)) {
    if (
      !line ||
      line.startsWith("-") ||
      line.startsWith("GRAPHIE;") ||
      line.startsWith("LEMME;")
    ) continue;

    const columns = line.split(";");
    if (columns.length < 18) continue;

    if (columns[0]) {
      currentLemma = parseLemma(columns);
      lemmas.push(currentLemma);
    }
    if (!currentLemma) continue;

    const form = columns[9]?.trim() ?? "";
    sourceForms++;
    currentLemma.forms.push({
      form: form.normalize("NFC"),
      number: columns[11]?.trim() ?? "",
    });
  }

  const unitSymbolLemmas: string[] = [];
  for (const lemma of lemmas) {
    const symbols = unitSymbolForms(lemma);
    if (
      symbols.size > 0 &&
      lemma.subcategory.toLocaleLowerCase("fr-FR") !== "abréviation"
    ) {
      unitSymbolLemmas.push(lemma.graphie);
    }

    for (const { form } of lemma.forms) {
      // Case-fold only independently reviewed lexical forms under their exact
      // source lemma. This keeps CD (disc), not cd (candela) or its prefixes.
      const word = form.toLocaleLowerCase("fr-FR");
      const reviewed = sourceOverrides.get(lemma.graphie)?.has(word) ?? false;
      const reason = rejectionReason(form, lemma, denylist, symbols, reviewed);
      if (reason) {
        rejected[reason]++;
        continue;
      }

      acceptedSourceForms++;
      words.add(reviewed ? word : form);
    }
  }

  return {
    words: [...words].sort((left, right) => left.localeCompare(right, "fr-FR")),
    rejected,
    sourceForms,
    acceptedSourceForms,
    unitSymbolLemmas: unitSymbolLemmas.sort((left, right) =>
      left.localeCompare(right, "fr-FR"),
    ),
  };
}

function parseDenylist(content: string): Set<string> {
  return new Set(
    content
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#")),
  );
}

async function main(): Promise<void> {
  const csv = await readFile(SOURCE_PATH, "utf8");
  const denylist = parseDenylist(await readFile(DENYLIST_PATH, "utf8"));
  const sourceOverrides = reviewedSourceOverrides(JSON.parse(await readFile(REVIEWS_PATH, "utf8")));
  const result = extractMorphalou(csv, denylist, sourceOverrides);
  const output = `${result.words.join("\n")}\n`;

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, output, "utf8");
  await writeFile(
    AUDIT_PATH,
    `${JSON.stringify(
      {
        source: {
          name: "Morphalou 3.1",
          license: "LGPL-LR",
          sourceFile: path.basename(SOURCE_PATH),
        },
        sourceForms: result.sourceForms,
        acceptedSourceForms: result.acceptedSourceForms,
        acceptedWords: result.words.length,
        denylistEntries: denylist.size,
        policy: {
          sourceMarkedAbbreviations: true,
          sourceMarkedVariants: true,
          unitSymbolFamilies: result.unitSymbolLemmas,
          vowellessLexicalExceptions: [],
          reviewedSourceLemmas: Object.fromEntries(
            [...sourceOverrides].map(([lemma, words]) => [lemma, [...words].sort()]),
          ),
        },
        rejected: result.rejected,
        output: {
          file: path.basename(OUTPUT_PATH),
          sha256: createHash("sha256").update(output).digest("hex"),
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  console.log(
    `Accepted ${result.words.length} unique words from ${result.sourceForms} source forms.`,
  );
  console.log(`Wrote ${OUTPUT_PATH}`);
}

if (import.meta.main) {
  await main();
}
