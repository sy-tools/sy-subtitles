#!/usr/bin/env bash
# Gives the browser tests of a CI job the site as a deploy publishes it, its
# code shrunk: a copy, because some tests read the source in site/.
set -euo pipefail

npm ci --ignore-scripts --prefix tools/shrink_site
cp -R site "$RUNNER_TEMP/site"
node tools/shrink_site/shrink.js "$RUNNER_TEMP/site"
echo "SY_E2E_SITE=$RUNNER_TEMP/site" >> "$GITHUB_ENV"
