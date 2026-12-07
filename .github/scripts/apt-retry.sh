#!/usr/bin/env bash
# Runs "$@" (an install that goes through apt, such as
# `playwright install webkit --with-deps`) with a deadline per attempt, and up
# to APT_RETRY_ATTEMPTS attempts. A runner's mirror now and then serves .debs
# at a crawl to that one runner; waiting it out can eat the whole job timeout,
# while a fresh attempt asking the other mirror first is quick.
#
# Between attempts:
# - the abandoned attempt's whole process tree is killed: playwright starts
#   `sudo apt-get`, whose dpkg and download methods would otherwise outlive
#   it and keep apt's locks;
# - an interrupted dpkg is finished (`dpkg --configure -a`), or every later
#   apt-get refuses to start;
# - the first two mirrors of apt's mirror list swap priorities.
# /var/cache/apt/archives is left alone: apt resumes the .debs it holds.
#
# APT_ROOT exists for the tests: they point it at a scratch tree.
set -u

attempts="${APT_RETRY_ATTEMPTS:-3}"
deadline="${APT_RETRY_DEADLINE:-180}"
repair_deadline="${APT_RETRY_REPAIR_DEADLINE:-60}"
apt_root="${APT_ROOT:-}"
mirrors="$apt_root/etc/apt/apt-mirrors.txt"
locks=(
  "$apt_root/var/lib/dpkg/lock-frontend"
  "$apt_root/var/lib/dpkg/lock"
  "$apt_root/var/cache/apt/archives/lock"
  "$apt_root/var/lib/apt/lists/lock"
)

if [ "$#" -eq 0 ]; then
  echo "::error::usage: apt-retry.sh <command> [args...]"
  exit 2
fi

# $1 and every live process under it. ps, not pgrep: the macOS one the tests
# run on has no way to walk a tree.
tree() {
  ps -A -o pid= -o ppid= | awk -v root="$1" '
    { parent[$1] = $2 }
    END {
      keep[root] = 1
      grew = 1
      while (grew) {
        grew = 0
        for (p in parent) if (!(p in keep) && (parent[p] in keep)) { keep[p] = 1; grew = 1 }
      }
      for (p in keep) print p
    }' | sort -n
}

# Freezes the tree until no new process appears in it, then kills it: killing
# a parent first would hand its children to init, out of reach of the walk.
# Most of the tree runs as root, hence sudo.
kill_tree() {
  local frozen="" now
  while :; do
    now=$(tree "$1" | tr '\n' ' ')
    [ "$now" = "$frozen" ] && break
    frozen=$now
    # shellcheck disable=SC2086 # one pid per word
    sudo kill -STOP $frozen 2>/dev/null
  done
  # shellcheck disable=SC2086
  sudo kill -KILL $frozen 2>/dev/null
}

# 124 when the deadline killed the command, as timeout(1) returns.
run_with_deadline() {
  local limit=$1 pid start status
  shift
  "$@" &
  pid=$!
  start=$SECONDS
  while kill -0 "$pid" 2>/dev/null; do
    # SECONDS counts whole seconds: -gt never cuts an attempt short.
    if [ $((SECONDS - start)) -gt "$limit" ]; then
      kill_tree "$pid"
      wait "$pid" 2>/dev/null
      return 124
    fi
    sleep 0.2
  done
  wait "$pid"
  status=$?
  return "$status"
}

release_locks() {
  local lock
  command -v fuser >/dev/null || return 0
  for lock in "${locks[@]}"; do
    [ -e "$lock" ] || continue
    if sudo fuser "$lock" >/dev/null 2>&1; then
      echo "::warning::$lock is still held after the attempt was killed; killing its holder"
      sudo fuser -k -KILL "$lock" >/dev/null 2>&1
    fi
  done
}

repair_dpkg() {
  run_with_deadline "$repair_deadline" sudo dpkg --configure -a
  local status=$?
  if [ "$status" -ne 0 ]; then
    echo "::warning::dpkg --configure -a ended with status $status; the next attempt may refuse to start"
  fi
}

# The mirror+file list ranks mirrors by `priority:N`. Only the first two swap:
# the third is security.ubuntu.com, which holds the security pocket alone.
swap_mirrors() {
  [ -f "$mirrors" ] || return 0
  if ! grep -q $'\tpriority:1$' "$mirrors" || ! grep -q $'\tpriority:2$' "$mirrors"; then
    return 0
  fi
  local swapped first
  swapped=$(awk 'BEGIN { FS = OFS = "\t" }
    $NF == "priority:1" { $NF = "priority:2"; print; next }
    $NF == "priority:2" { $NF = "priority:1" }
    { print }' "$mirrors")
  printf '%s\n' "$swapped" | sudo tee "$mirrors" >/dev/null
  first=$(awk -F '\t' '$NF == "priority:1" { print $1 }' "$mirrors")
  echo "the next attempt asks $first first"
}

for attempt in $(seq 1 "$attempts"); do
  echo "::group::attempt $attempt of $attempts: $*"
  run_with_deadline "$deadline" "$@"
  status=$?
  echo "::endgroup::"
  [ "$status" -eq 0 ] && exit 0

  if [ "$status" -eq 124 ]; then
    why="still running after $deadline s (a slow mirror?)"
  else
    why="exit status $status"
  fi
  if [ "$attempt" -eq "$attempts" ]; then
    echo "::error::attempt $attempt of $attempts: $why; giving up on: $*"
    exit 1
  fi
  echo "::warning::attempt $attempt of $attempts abandoned: $why; retrying"
  release_locks
  repair_dpkg
  swap_mirrors
done
