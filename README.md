# French Morphalou strict dictionary

This repository produces the French word list used by ABCx3 from **Morphalou 3.1**.

The output retains accepted inflected forms: conjugations, plurals, and gender variants. It excludes unreviewed source-marked abbreviations, linked spelling variants, multiword locutions, uppercase entries, forms below the minimum length, unsupported characters, International System of Units (SI) symbol families, consonant-only codes and written shorthand, and narrow reviewed exclusions in `denylist.txt`.

The processor groups source rows by lemma before filtering. Morphalou represents the candela symbol `cd` and its SI-prefixed forms (`mcd`, `pcd`, and others) as ordinary noun forms. The processor recognizes those families and rejects the symbols while retaining spelled-out units such as `hertz` and legitimate homonyms supplied by another lemma. French interjections such as `brr` remain accepted. CRWTH and CRWTHS are explicitly excluded by the game-vocabulary decision of 2026-09-14.

Established spoken abbreviations remain valid even when pronounced letter by
letter. Reviewed `sourceLemmas` in `reviewed-words.json` allow exact lexical
forms through the abbreviation, capitalization, and consonant-only filters.
For example, `CD` under the compact-disc lemma becomes `cd`; the unrelated
candela family is still rejected. No other uppercase forms, dotted spellings,
or plurals are inferred from those decisions. Explicit denylist entries and
structural and unit-symbol checks retain precedence.

## Build

```sh
bun run build
bun test
```

The generated game list is `output/french_fr_fr_morphalou_strict.txt`; `output/audit.json` records accepted and rejected counts.

Before generating a backend artifact, run the dictionary workspace's
`bun run apply:one-letter-words` and `bun run audit:one-letter-words`. That
separate policy adds the four reviewed single-letter words; the extractor's
audit describes its output before those additions.

## Reproducible source review

`reviewed-words.json` records exact exclusions, protected lexical words, and
uncertain candidates with reasons and references. Its exclusion entries are
implemented in `denylist.txt`; regression tests check those decisions and
protect legitimate homonyms and spoken initialisms. The policy confirmed on
2026-09-14 is to remove written-only shorthand and errors while retaining
established spoken words, including letter-by-letter initialisms. CRWTH and
CRWTHS are a specific user-requested exclusion, not a claim that the instrument
name is an abbreviation. The output is not an official Scrabble word list.

After applying the single-letter policy, run:

```sh
bun run audit --output-dir "artifacts/French Dictionary Source Audit" --strict
```

The read-only audit scans every output word and every source form. It checks
duplicates, shape, source provenance, and reviewed decisions, and exports
candidate records for short or vowelless words, shortened forms, missing
grammatical classifications, weak source metadata, and unusual length.
Add `--baseline /path/to/previous-wordlist.txt` to record exact additions and
removals. Candidate signals never remove words and do not imply invalidity.
`--strict` fails on structural errors or violated explicit decisions, not on
unresolved lexical candidates.

## Scope and limitations

Morphalou is a morphological lexicon, not an official Scrabble word list. Its documentation states that proper names are excluded in principle, but some lexicalized names may remain. The processor filters unreviewed uppercase forms and preserves an audit trail. Dictionary evidence must distinguish a lexical noun from a written abbreviation entry; inclusion in an abbreviation table alone does not settle acceptance.

## Licence and attribution

Morphalou 3.1 is distributed under the **LGPL-LR** (Lesser General Public License for Linguistic Resources). The generated dictionary is a derived linguistic resource and is distributed under the same licence. Preserve this notice and the source attribution when distributing the output.

Source: ATILF/CNRS, *Morphalou 3.1*, https://hdl.handle.net/11403/morphalou/v3.1.

## Modification notice

ABCx3 modified the source data on 2026-06-22 by filtering source-marked abbreviations, spelling variants, uppercase entries, unsupported forms, and the reviewed entries in `denylist.txt`. On 2026-07-20, the processor was tightened to reject unmarked written codes and SI unit-symbol families, while restoring lowercase words that had been mistaken for proper names. The reproducible processor and the resulting word list are included in this repository under LGPL-LR.

On 2026-09-14, a source review excluded 39 additional spellings: written-only
abbreviations, symbols, malformed entries, and the explicitly requested CRWTH
and CRWTHS. It restored nine dictionary-attested lexical forms previously lost
to overly broad filters. The source-form counter now ignores the section
heading. Uncertain specialist and historical words remain pending lexical
review; this review does not certify the entire list as error-free.
