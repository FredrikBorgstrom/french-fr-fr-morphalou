#!/usr/bin/env sh

set -eu

ROOT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
INPUT_DIR="$ROOT_DIR/input"
ARCHIVE_PATH="$INPUT_DIR/Morphalou3.1_formatCSV_toutEnUn.zip"
CSV_PATH="$INPUT_DIR/Morphalou3.1_CSV.csv"
SOURCE_URL="https://huggingface.co/datasets/datasets-CNRS/Morphalou/resolve/main/Morphalou3.1_formatCSV_toutEnUn.zip?download=true"

mkdir -p "$INPUT_DIR"

if [ ! -f "$ARCHIVE_PATH" ]; then
  curl --fail --location --silent --show-error "$SOURCE_URL" --output "$ARCHIVE_PATH"
fi

unzip -p "$ARCHIVE_PATH" '*/Morphalou3.1_CSV.csv' > "$CSV_PATH"
test -s "$CSV_PATH"

printf 'Prepared %s\n' "$CSV_PATH"
