# Chess (built by the factory)

This folder is the product. It starts empty on purpose: the factory builds it, one issue at a time.

Ground rules every task follows (the refinement prompt and `CLAUDE.md` repeat them):

- Plain HTML, CSS and JavaScript ES modules. No build step, no frameworks, no npm dependencies.
- Game logic in `src/`, with no DOM code, so it can be tested.
- Tests in `test/`, run with Node's built-in runner: `node --test` from this folder.
- UI in `index.html` and `ui/`. Because ES modules do not load from `file://` in every browser, try it with a tiny local server, for example `python3 -m http.server` in this folder, then open http://localhost:8000.
