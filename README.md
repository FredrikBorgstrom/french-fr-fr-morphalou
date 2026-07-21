# French Morphalou strict dictionary

This repository produces the French word list used by ABCx3 from **Morphalou 3.1**.

The output retains all accepted inflected forms: conjugations, plurals, and gender variants. It excludes source-marked abbreviations, linked spelling variants, multiword locutions, uppercase entries, short forms, forms containing unsupported characters, SI unit-symbol families, consonant-only codes and written shorthand, and narrow reviewed exclusions in `denylist.txt`.

The processor groups source rows by lemma before filtering. This matters for symbol families: Morphalou represents the candela symbol `cd` and its SI-prefixed forms (`mcd`, `pcd`, and others) as ordinary noun forms. The processor recognizes those source families and rejects the symbols while retaining spelled-out units such as `hertz` and legitimate homonyms supplied by another lemma. Vowelless French interjections and the lexical word `crwth` remain accepted.

## Build

```sh
bun run build
bun test
```

The generated game list is `output/french_fr_fr_morphalou_strict.txt`; `output/audit.json` records accepted and rejected counts.

## Scope and limitations

Morphalou is a morphological lexicon, not an official Scrabble word list. Its documentation states that proper names are excluded in principle, but some lexicalized names may remain. This processor therefore removes uppercase forms and retains a reproducible audit trail; an official ODS licence would still be required to claim ODS compatibility.

## Licence and attribution

Morphalou 3.1 is distributed under the **LGPL-LR** (Lesser General Public License for Linguistic Resources). The generated dictionary is a derived linguistic resource and is distributed under the same licence. Preserve this notice and the source attribution when distributing the output.

Source: ATILF/CNRS, *Morphalou 3.1*, https://hdl.handle.net/11403/morphalou/v3.1.

## Modification notice

ABCx3 modified the source data on 2026-06-22 by filtering source-marked abbreviations, spelling variants, uppercase entries, unsupported forms, and the reviewed entries in `denylist.txt`. On 2026-07-20, the processor was tightened to reject unmarked written codes and SI unit-symbol families, while restoring lowercase words that had been mistaken for proper names. The reproducible processor and the resulting word list are included in this repository under LGPL-LR.
