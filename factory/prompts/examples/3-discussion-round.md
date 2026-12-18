# Rough task
Issue #7: Computer opponent: easy
I want to be able to play against the computer. Easy level.

Depends on: #2

# Discussion so far
--- FACTORY (previous draft) (2026-12-18T10:00:00Z) ---
## Specification

**Goal.** Add a computer opponent at an "easy" level that the player can play a full game against.

**Why.** So one person can play alone.

**In scope.**
- a computer player that makes legal moves
- a way to start a game against the computer

**Out of scope.**
- medium and hard levels

**Depends on.** #2 (rules for the basic moves).

**Constraints.**
- change only `chess/`
- no new dependencies

**Acceptance criteria.**
- [ ] the computer only makes legal moves
- [ ] the owner can start a game against the computer in the browser

**Test plan.** Tests in `chess/test/opponent-easy.test.js` that check the computer's move is always legal.

**Size.** Medium.

## Questions for you

1. What should "easy" mean: completely random legal moves, or random moves that still take a piece when it can?
2. Should the player choose to play white or black, or always white?

## Advice

None.

--- OWNER (2026-12-18T10:20:00Z) ---
1. Random legal moves, but always take a piece if it can.
2. The player chooses white or black before the game starts.
