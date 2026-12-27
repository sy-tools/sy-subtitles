#!/usr/bin/env bash
# Runs "$@" (an install that goes through apt, such as
# `playwright install webkit --with-deps`) up to APT_RETRY_ATTEMPTS times. A
# runner's mirror now and then serves .debs at a crawl to that one runner;
# waiting it out can eat the whole job timeout, while a fresh attempt asking
# the other mirror first is quick.
#
# Every attempt but the last is abandoned after APT_RETRY_DEADLINE seconds,
# unless apt has begun installing: once dpkg has run, the downloads are done,
# and a dpkg killed mid-unpack is the worst state to leave. So the deadline
# waits while dpkg runs, and while the apt-get that ran it lives on to run it
# again; what follows the install (playwright's browser download, from its
# own CDN) then gets APT_RETRY_AFTER_INSTALL seconds of its own. The last
# attempt has no deadline: the job's timeout bounds it, as it bounded the
# install before the retries.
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
after_install="${APT_RETRY_AFTER_INSTALL:-30}"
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
if ! [[ "$attempts" =~ ^[1-9][0-9]*$ ]]; then
  echo "::error::APT_RETRY_ATTEMPTS must be a whole number from 1, got '$attempts'"
  exit 2
fi
if ! [[ "$deadline" =~ ^[1-9][0-9]*$ ]]; then
  echo "::error::APT_RETRY_DEADLINE must be a whole number of seconds from 1, got '$deadline'"
  exit 2
fi
if ! [[ "$after_install" =~ ^[1-9][0-9]*$ ]]; then
  echo "::error::APT_RETRY_AFTER_INSTALL must be a whole number of seconds from 1, got '$after_install'"
  exit 2
fi

# "pid name" for $1 and every live process under it; nothing once $1 has
# exited, though the shell may not have reaped it yet. ps, not pgrep: the
# macOS one the tests run on has no way to walk a tree.
tree() {
  ps -A -o pid= -o ppid= -o stat= -o comm= | awk -v root="$1" '
    $3 ~ /^Z/ { next }
    {
      parent[$1] = $2
      name = $0
      sub(/^ *[0-9]+ +[0-9]+ +[^ ]+ +/, "", name)
      sub(/.*\//, "", name)
      named[$1] = name
    }
    END {
      if (!(root in parent)) exit
      keep[root] = 1
      grew = 1
      while (grew) {
        grew = 0
        for (p in parent) if (!(p in keep) && (parent[p] in keep)) { keep[p] = 1; grew = 1 }
      }
      for (p in keep) print p, named[p]
    }' | sort -n
}

# Freezes the tree until no new process appears in it, then kills it: killing
# a parent first would hand its children to init, out of reach of the walk.
# Most of the tree runs as root, hence sudo.
kill_tree() {
  local frozen="" now
  while :; do
    now=$(tree "$1" | awk '{ printf "%s ", $1 }')
    [ "$now" = "$frozen" ] && break
    frozen=$now
    # shellcheck disable=SC2086 # one pid per word
    sudo kill -STOP $frozen 2>/dev/null
  done
  # shellcheck disable=SC2086
  sudo kill -KILL $frozen 2>/dev/null
}

# Whether the "pid name" lines in $1 name a process $2.
names() {
  printf '%s\n' "$1" | awk -v name="$2" '$2 == name { found = 1 } END { exit !found }'
}

# Whether ps could not read a name in the "pid name" lines in $1. A quirk of
# macOS's ps, where the tests run: it then prints the executable's name in
# parentheses, which for dpkg run through a symlink is not "dpkg". Linux's ps
# reads names from the kernel, so on a runner this never matches.
unread() {
  printf '%s\n' "$1" | awk '$2 ~ /^\(.*\)$/ { found = 1 } END { exit !found }'
}

# The script runs one command at a time, so its job table holds that one:
# unlike `kill -0 $pid`, it cannot mistake a recycled pid for the command.
running() {
  [ -n "$(jobs -pr)" ]
}

# Runs "${@:2}" with a deadline of $1 seconds (empty: none). Sets
# `abandoned` when it killed the command for running past it.
#
# Past the deadline it looks at the command's process tree every 0.2 s, and
# acts only on what two looks in a row agree on: one look can catch ps
# misnaming a process (macOS's names it after its interpreter now and then),
# and apt-get runs dpkg for a moment to query it before it downloads anything.
run_with_deadline() {
  local limit=$1 pid start procs idle=0 dpkg_looks=0 installing="" unread_looks=0
  shift
  abandoned=""
  "$@" &
  pid=$!
  start=$SECONDS
  while running; do
    # SECONDS counts whole seconds: -gt never cuts an attempt short.
    if [ -n "$limit" ] && [ $((SECONDS - start)) -gt "$limit" ]; then
      procs=$(tree "$pid")
      if unread "$procs"; then
        unread_looks=$((unread_looks + 1))
      else
        unread_looks=0
      fi
      if [ -z "$procs" ]; then
        # It has just exited; the next look at the job table sees that.
        idle=0
        dpkg_looks=0
      elif names "$procs" dpkg; then
        idle=0
        dpkg_looks=$((dpkg_looks + 1))
        if [ "$dpkg_looks" -ge 2 ] && [ -z "$installing" ]; then
          installing=1
          echo "past the ${limit} s deadline, but dpkg is running: waiting for the install to finish"
        fi
      elif [ "$unread_looks" -ge 1 ] && [ "$unread_looks" -le 2 ]; then
        # The next look decides; but not forever, for a tree that keeps
        # forking and exiting always has a process ps could not read.
        :
      elif [ -n "$installing" ] && names "$procs" apt-get; then
        # Between two of the dpkg runs of one install.
        idle=0
      else
        dpkg_looks=0
        idle=$((idle + 1))
      fi
      if [ "$idle" -ge 2 ] && [ -n "$installing" ]; then
        # What follows the install (playwright's browser download, from its
        # own CDN) did not spend the time the install did: a window of its own.
        echo "apt has finished installing: the rest of the attempt gets ${after_install} s"
        installing=""
        idle=0
        limit=$after_install
        start=$SECONDS
      elif [ "$idle" -ge 2 ]; then
        # The group's stderr swallows the shell's own report of the kill,
        # whether it comes before the wait or from it.
        {
          kill_tree "$pid"
          wait "$pid"
        } 2>/dev/null
        abandoned=1
        return 1
      fi
    fi
    sleep 0.2
  done
  wait "$pid"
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
  sudo env DEBIAN_FRONTEND=noninteractive dpkg --configure -a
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
  if [ "$attempt" -lt "$attempts" ]; then
    limit=$deadline
    echo "::group::attempt $attempt of $attempts, deadline $deadline s: $*"
  else
    limit=""
    echo "::group::attempt $attempt of $attempts, no deadline but the job's: $*"
  fi
  attempt_start=$SECONDS
  run_with_deadline "$limit" "$@"
  status=$?
  echo "::endgroup::"
  [ "$status" -eq 0 ] && exit 0

  if [ -n "$abandoned" ]; then
    why="still running after $((SECONDS - attempt_start)) s (a slow mirror?)"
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
