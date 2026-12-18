#!/usr/bin/env bash
# Creates (or updates) the factory's 9 state labels. Safe to run more than once.
# Names, colours and descriptions follow docs/design.md, section 2.
#
# Usage (needs the GitHub CLI, logged in with `gh auth login`):
#   ./scripts/setup-labels.sh                                      # inside the repo
#   ./scripts/setup-labels.sh bananpalme/Software-Factory-Chessgame # from anywhere
#
# Colours follow the factory diagram: orange = you act, purple = the AI works,
# pink = n8n moves the task on.
set -euo pipefail

REPO="${1:-}"

ORANGE=F9C784
PURPLE=D7C4F2
PINK=F8C8D8

label() {
  if [[ -n "$REPO" ]]; then
    gh label create "$1" --color "$2" --description "$3" --force --repo "$REPO"
  else
    gh label create "$1" --color "$2" --description "$3" --force
  fi
}

label "Ideas"              "$ORANGE" "You wrote a rough task"
label "Refining"           "$PURPLE" "The AI step rewrites it into a plain task"
label "Ready for approval" "$ORANGE" "Read the AI's version: comment, or set Approved"
label "Approved"           "$PINK"   "Only you set this. Waits for the factory"
label "Building"           "$PURPLE" "The coding agent works on branch issue-N"
label "Waiting for you"    "$ORANGE" "The agent asked a question (basic B)"
label "Stuck"              "$ORANGE" "The agent failed or ran over 30 min (basic B)"
label "Your QA"            "$ORANGE" "Check the pull request: merge, close or send back"
label "Done"               "$PINK"   "Merged or closed"

echo "The 9 state labels are ready."
