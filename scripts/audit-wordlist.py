"""Audit the whole French output with source provenance and reviewed decisions.

Read-only: reports candidates, never removes words. Rules are triage signals,
not evidence that an uncommon word is invalid. Uses only the Python standard
library so a future dictionary build can repeat the review locally.
"""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import subprocess
import unicodedata


ROOT = Path(__file__).resolve().parents[1]
VOWELS = re.compile("[aeiouyàâäéèêëïîôùûüÿœæ]")
VALID = re.compile(r"[a-zàâäéèêëïîôùûüÿçœæ]+(?:[-'][a-zàâäéèêëïîôùûüÿçœæ]+)*")


def source_rows(path, source_overrides):
    lemma = None
    started = False
    with path.open(encoding="utf-8-sig") as stream:
        for line_number, line in enumerate(stream, 1):
            columns = [unicodedata.normalize("NFC", c.strip()) for c in line.rstrip("\r\n").split(";")]
            if columns[0] == "GRAPHIE":
                started = True
                continue
            if not started or len(columns) < 18:
                continue
            if columns[0]:
                lemma = {
                    "lemma": columns[0], "lemma_id": columns[1],
                    "category": columns[2], "subcategory": columns[3],
                    "linked_lemmas": columns[6], "lemma_origins": columns[8],
                }
            if lemma is not None:
                form = columns[9]
                word = form.lower() if form.lower() in source_overrides.get(lemma["lemma"], set()) else form
                yield word, {
                    **lemma, "number": columns[11], "origins": columns[17],
                    "source_line": line_number, "source_form": form,
                }


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(args):
    word_path = args.wordlist.resolve()
    ordered = word_path.read_text(encoding="utf-8").splitlines()
    words = set(ordered)
    decisions = json.loads(args.decisions.read_text(encoding="utf-8"))
    reviews = {word: entry for entry in decisions["entries"] for word in entry["words"]}
    source_overrides = defaultdict(set)
    for entry in decisions["entries"]:
        for lemma in entry.get("sourceLemmas", []):
            if entry["decision"] != "retain":
                raise ValueError("Source lemma overrides must be retention decisions")
            source_overrides[lemma].update(entry["words"])
    candidates = defaultdict(set)
    issues = defaultdict(list)
    for word in ordered:
        if not word:
            issues["empty"].append(word)
        if word != unicodedata.normalize("NFC", word):
            issues["not_normalized"].append(word)
        if not VALID.fullmatch(word):
            issues["invalid_shape"].append(word)
        if len(word) <= 3:
            candidates[word].add("short_word")
        if not VOWELS.search(word):
            candidates[word].add("vowelless")
        if len(word) > 25:
            candidates[word].add("long_word")
        if re.search(r"(.)\1{2,}", word):
            candidates[word].add("repeated_letter")
    duplicates = sorted(w for w, n in Counter(ordered).items() if n > 1)
    if duplicates:
        issues["duplicates"] = duplicates

    source_count = 0
    source_words = set()
    for word, row in source_rows(args.source, source_overrides):
        source_count += 1
        if word not in words:
            continue
        source_words.add(word)
        lemma = row["lemma"]
        if not row["category"]:
            candidates[word].add("unclassified_source")
        if lemma != lemma.lower():
            candidates[word].add("capitalized_lemma")
        if (row["category"] != "Verbe" and len(lemma) >= 5
                and len(word) <= len(lemma) * 0.65 and row["origins"] == "lefff"):
            candidates[word].add("shortened_source_form")
        if len(word) <= 6 and not row["origins"]:
            candidates[word].add("short_form_without_origin")

    for word, review in reviews.items():
        candidates[word].add("reviewed_" + review["decision"])
        if review["decision"] == "exclude" and word in words:
            issues["excluded_word_present"].append(word)
        if review["decision"] == "retain" and word not in words:
            issues["protected_word_missing"].append(word)
    if words - source_words:
        issues["no_source_record"] = sorted(words - source_words)

    # Keep full provenance only for candidates; a second streaming pass avoids
    # retaining almost a million records in memory on every run.
    provenance = defaultdict(list)
    for word, row in source_rows(args.source, source_overrides):
        if word in candidates:
            provenance[word].append(row)
    records = []
    for word in sorted(candidates):
        review = reviews.get(word)
        records.append({
            "word": word, "present": word in words,
            "signals": sorted(candidates[word]),
            "decision": review["decision"] if review else "unreviewed",
            "reason": review["reason"] if review else "Triage candidate; no exclusion authorized by this audit.",
            "references": review.get("references", []) if review else [],
            "source_records": provenance[word],
        })
    result = {
        "source_revision": subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip(),
        "source_csv_sha256": sha256(args.source),
        "wordlist_sha256": sha256(word_path),
        "decisions_sha256": sha256(args.decisions),
        "reviewed_source_lemmas": {lemma: sorted(words) for lemma, words in source_overrides.items()},
        "source_form_records": source_count,
        "output_lines": len(ordered), "unique_words": len(words),
        "words_with_source_records": len(source_words),
        "hyphenated_words": sum("-" in w for w in words),
        "apostrophe_words": sum("'" in w for w in words),
        "candidate_words": sum(r["present"] for r in records),
        "signals": dict(sorted(Counter(s for r in records if r["present"] for s in r["signals"]).items())),
        "decisions": dict(sorted(Counter(r["decision"] for r in records).items())),
        "issues": dict(issues),
        "limitations": [
            "Source rows include every interpretation of a spelling, including rows rejected by the extractor; a suspect interpretation does not invalidate a legitimate homonym.",
            "Candidate rules are not a semantic proof. Unreviewed and review entries remain unchanged.",
            "This is not an official Scrabble comparison and does not establish exhaustive lexical correctness.",
            "Hyphenated and apostrophe words are counted, not silently rewritten or classified as errors.",
        ],
    }
    if args.baseline:
        before = set(args.baseline.read_text(encoding="utf-8").splitlines())
        result["removed"] = sorted(before - words)
        result["added"] = sorted(words - before)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for filename, data in [("source-audit.json", result), ("source-candidates.json", records)]:
        (args.output_dir / filename).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    lines = ["# French dictionary source audit", "",
             f"- Source form records: {source_count:,}",
             f"- Unique output words: {len(words):,}",
             f"- Words linked to source records: {len(source_words):,}",
             f"- Candidate words present: {result['candidate_words']:,}",
             f"- Structural / reviewed-policy failures: {sum(len(v) for v in issues.values()):,}",
             "", "## Reviewed entries", "", "| Words | Decision | Reason |", "|---|---|---|"]
    for entry in decisions["entries"]:
        lines.append("| " + ", ".join(entry["words"]) + " | " + entry["decision"] + " | " + entry["reason"] + " |")
    lines += ["", "## Limits", ""] + ["- " + item for item in result["limitations"]]
    lines += ["", "Full candidate provenance is in `source-candidates.json`; metrics and optional baseline changes are in `source-audit.json`.", ""]
    (args.output_dir / "source-audit.md").write_text("\n".join(lines), encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k not in {"limitations"}}, ensure_ascii=False, indent=2))
    return 1 if args.strict and issues else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "input/Morphalou3.1_CSV.csv")
    parser.add_argument("--wordlist", type=Path, default=ROOT / "output/french_fr_fr_morphalou_strict.txt")
    parser.add_argument("--decisions", type=Path, default=ROOT / "reviewed-words.json")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--strict", action="store_true", help="Fail on structural errors or violated reviewed decisions, not on uncertain candidates.")
    raise SystemExit(run(parser.parse_args()))
