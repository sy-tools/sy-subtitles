#!/usr/bin/env bash
# Runs `pytest "$@"` ROUNDS times (1-5, default 1), adding `-k "$SELECT"` when
# SELECT is set. Every round runs even after one fails: a flake is measured by
# how many rounds fail, not by the first. Both come from a workflow_dispatch
# and arrive through the environment, never pasted into a script.
set -u

rounds="${ROUNDS:-1}"
if ! [[ "$rounds" =~ ^[1-5]$ ]]; then
  echo "::error::rounds must be 1-5, got '$rounds'"
  exit 1
fi

args=("$@")
if [ -n "${SELECT:-}" ]; then args+=(-k "$SELECT"); fi

failed=0
for round in $(seq 1 "$rounds"); do
  echo "::group::round $round of $rounds"
  pytest "${args[@]}" || { failed=$((failed + 1)); echo "::error::round $round of $rounds failed"; }
  echo "::endgroup::"
done
echo "failed rounds: $failed of $rounds"
[ "$failed" -eq 0 ]
