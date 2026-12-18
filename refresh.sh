#!/bin/sh
# Refresh a local build only. No hosted deployment and no trading credentials.
set -eu
cd "$(dirname "$0")"
python3 -m engine.digital
python3 -m engine.fetch --refresh
python3 -m engine.build --standalone POLARIS-LAB.html
node scripts/compare.cjs > raw/validation.tmp
mv raw/validation.tmp raw/validation.json
