import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_PATH = process.argv[2] ?? path.join(ROOT_DIR, 'input', 'Morphalou3.1_CSV.csv');
const OUTPUT_PATH = process.argv[3] ?? path.join(ROOT_DIR, 'output', 'french_fr_fr_morphalou_strict.txt');
const AUDIT_PATH = process.argv[4] ?? path.join(ROOT_DIR, 'output', 'audit.json');
const DENYLIST_PATH = path.join(ROOT_DIR, 'denylist.txt');

const MIN_WORD_LENGTH = 2;
const VALID_FRENCH_WORD = /^[a-zàâäéèêëïîôùûüÿçœæ]+(?:[-'][a-zàâäéèêëïîôùûüÿçœæ]+)*$/u;

type Lemma = {
  category: string;
  subcategory: string;
  locution: string;
  linkedLemmas: string;
};

type RejectionReason =
  | 'empty'
  | 'uppercase'
  | 'abbreviation'
  | 'variant'
  | 'locution'
  | 'denylisted'
  | 'tooShort'
  | 'invalidCharacters';

type ExtractionResult = {
  words: string[];
  rejected: Record<RejectionReason, number>;
  sourceForms: number;
};

function createRejectionCounts(): Record<RejectionReason, number> {
  return {
    empty: 0,
    uppercase: 0,
    abbreviation: 0,
    variant: 0,
    locution: 0,
    denylisted: 0,
    tooShort: 0,
    invalidCharacters: 0,
  };
}

function parseLemma(columns: string[]): Lemma {
  return {
    category: columns[2]?.trim() ?? '',
    subcategory: columns[3]?.trim() ?? '',
    locution: columns[4]?.trim() ?? '',
    linkedLemmas: columns[6]?.trim() ?? '',
  };
}

function rejectionReason(form: string, lemma: Lemma, denylist: Set<string>): RejectionReason | null {
	if (!form) return 'empty';
	if (lemma.subcategory.toLocaleLowerCase('fr-FR') === 'abréviation') return 'abbreviation';
	if (lemma.linkedLemmas.toLocaleLowerCase('fr-FR').includes('variante du lemme')) return 'variant';
	if (lemma.locution) return 'locution';
	if (form !== form.toLocaleLowerCase('fr-FR')) return 'uppercase';

	const word = form.normalize('NFC');
	if ([...word].length < MIN_WORD_LENGTH) return 'tooShort';
	if (!VALID_FRENCH_WORD.test(word)) return 'invalidCharacters';
	if (denylist.has(word)) return 'denylisted';
	return null;
}

export function extractMorphalou(csv: string, denylist = new Set<string>()): ExtractionResult {
  const words = new Set<string>();
  const rejected = createRejectionCounts();
  let currentLemma: Lemma | null = null;
  let sourceForms = 0;

  for (const line of csv.split(/\r?\n/u)) {
    if (!line || line.startsWith('-') || line.startsWith('GRAPHIE;')) continue;

    const columns = line.split(';');
		if (columns.length < 18) continue;

    if (columns[0]) currentLemma = parseLemma(columns);
    if (!currentLemma) continue;

    const form = columns[9]?.trim() ?? '';
    sourceForms++;
		const reason = rejectionReason(form, currentLemma, denylist);
    if (reason) {
      rejected[reason]++;
      continue;
    }

    words.add(form.normalize('NFC'));
  }

  return {
    words: [...words].sort((left, right) => left.localeCompare(right, 'fr-FR')),
    rejected,
    sourceForms,
  };
}

function parseDenylist(content: string): Set<string> {
	return new Set(
		content
			.split(/\r?\n/u)
			.map((line) => line.trim())
			.filter((line) => line.length > 0 && !line.startsWith('#')),
	);
}

async function main(): Promise<void> {
  const csv = await readFile(SOURCE_PATH, 'utf8');
	const denylist = parseDenylist(await readFile(DENYLIST_PATH, 'utf8'));
	const result = extractMorphalou(csv, denylist);

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${result.words.join('\n')}\n`, 'utf8');
  await writeFile(
    AUDIT_PATH,
    `${JSON.stringify(
      {
        source: {
          name: 'Morphalou 3.1',
          license: 'LGPL-LR',
          sourceFile: path.basename(SOURCE_PATH),
        },
        sourceForms: result.sourceForms,
        acceptedWords: result.words.length,
		denylistEntries: denylist.size,
        rejected: result.rejected,
      },
      null,
      2,
    )}\n`,
    'utf8',
  );

  console.log(`Accepted ${result.words.length} unique words from ${result.sourceForms} source forms.`);
  console.log(`Wrote ${OUTPUT_PATH}`);
}

if (import.meta.main) {
  await main();
}
