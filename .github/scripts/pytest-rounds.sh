#!/usr/bin/env bash
# Runs `pytest "$@"` ROUNDS times (1-5, default 1), adding `-k "$SELECT"` when
# SELECT is set. Every round runs even after one fails: a flake is measured by
# how many rounds fail, not by the first. Both come from a workflow_dispatch
# and arrive through the environment, never pasted into a script.
#
# ROUNDS_BUDGET_SECONDS, when set, stops before a round that the longest one
# so far says would not finish inside it. A job that hits its timeout is
# cancelled and never prints the count of failed rounds, which is the result.
set -u

rounds="${ROUNDS:-1}"
if ! [[ "$rounds" =~ ^[1-5]$ ]]; then
  echo "::error::rounds must be 1-5, got '$rounds'"
  exit 1
fi
budget="${ROUNDS_BUDGET_SECONDS:-}"
if [ -n "$budget" ] && ! [[ "$budget" =~ ^[0-9]+$ ]]; then
  echo "::error::ROUNDS_BUDGET_SECONDS must be a whole number of seconds, got '$budget'"
  exit 1
fi

args=("$@")
if [ -n "${SELECT:-}" ]; then args+=(-k "$SELECT"); fi

failed=0
ran=0
longest=0
for round in $(seq 1 "$rounds"); do
  if [ -n "$budget" ] && [ "$ran" -gt 0 ] && [ $((SECONDS + longest)) -gt "$budget" ]; then
    echo "::warning::stopped after $ran of $rounds rounds: the next would not finish inside ${budget}s"
    break
  fi
  echo "::group::round $round of $rounds"
  start=$SECONDS
  pytest "${args[@]}" || { failed=$((failed + 1)); echo "::error::round $round of $rounds failed"; }
  took=$((SECONDS - start))
  if [ "$took" -gt "$longest" ]; then longest=$took; fi
  ran=$((ran + 1))
  echo "::endgroup::"
done
echo "failed rounds: $failed of $ran"
[ "$failed" -eq 0 ]
