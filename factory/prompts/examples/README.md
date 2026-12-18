# Manual test of the refinement prompt

These are sample user messages in the exact format W1 sends (see the "Your input" section in `../refine.md`).

How to test, in ChatGPT or the OpenAI playground:

1. Put the whole of `../refine.md` as the system prompt (in ChatGPT: paste it first, then write "Wait for the task").
2. Send one example file as the user message.
3. Check the output:

| Example | What should happen |
|---|---|
| `1-clear-task.md` | All headings in order. Every acceptance criterion can be checked. At least one criterion can be checked by hand in the browser. |
| `2-vague-task.md` | At least one real question about what "easy" means, instead of choosing for you. |
| `3-discussion-round.md` | A complete new version. Questions 1 and 2 are gone, and their answers (take a piece when possible, the player chooses a colour) are in the specification. |
| all | No "approved", "ready to build" or similar. No HTML comments. Not wrapped in a code block. |
