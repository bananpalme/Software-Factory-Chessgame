# The specification template

The AI step (W1) rewrites each rough idea into a specification that follows a fixed template. The full prompt is [`factory/prompts/refine.md`](../factory/prompts/refine.md). This page explains why each part is there.

## Sections

| Section | Why it is there |
|---|---|
| **Goal** | The agent needs one clear result to aim for, described as something the owner can see or try, not as code. |
| **Why** | When the specification does not cover a detail, the reason lets the agent choose sensibly instead of asking about everything. |
| **In scope** | It lists what has to be delivered, so nothing is forgotten. |
| **Out of scope** | Agents tend to do too much. An explicit list of what not to do tells the agent where to stop, and keeps pull requests small enough to review. |
| **Depends on** | Some tasks need others first (the computer opponent needs the move rules). Writing it down lets me approve tasks in the right order. |
| **Constraints** | It names the folders the agent may change, and the technical rules (no dependencies, logic separate from UI). That limits the damage a wrong run can do and keeps the code testable. |
| **Acceptance criteria** | Each item is one statement that can be checked, preferably by an automated test with concrete inputs and outputs. They are what I review the pull request against, and what the agent's tests prove. |
| **Test plan** | It tells the agent which tests to write, and tells me what to try by hand in QA. |
| **Size** | Large tasks fail more often and are hard to review. The AI flags them and proposes a split before any code is written. |
| **Questions for you** | The factory's rule is "ask instead of guessing". Questions found here, before approval, are cheaper than questions the agent hits while building. |
| **Advice** | Room for the AI to warn about a risk or suggest something simpler, without mixing that into the specification itself. |

## Rules in the prompt

| Rule | Why |
|---|---|
| Additions are marked **"Assumption:"** | I can see at a glance what the AI decided on its own, and reject it before approving. |
| A **complete new version** after each round | The agent builds from the newest specification comment. It must not have to merge several drafts. |
| The AI **never approves** | "The AI advises, it never approves." Approval is my decision, and it is a label only I set. |
| **Markdown only**, fixed headings | The output is posted as-is as a comment. Fixed headings make every specification look the same, which makes reviewing faster. |
| **Project context** in the prompt | The agent only sees the issue. Ground rules (stack, folders, test command) are repeated in every specification, so the agent never has to guess them. |

## What the factory adds, not the AI

The markers `<!-- factory-bot -->` and `<!-- factory-spec -->` and the footer with what to do next are added by W1. The model never writes them, so it cannot forget them or put them in the wrong place.
