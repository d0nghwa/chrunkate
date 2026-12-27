# [chrunkate](https://d0nghwa.github.io/chrunkate/)

In-browser Minecraft: Java Edition chunk pruner. World files stay on your device — parsing, rendering, selection, and `.zip` export all run locally in the browser via Rust/WASM and Web Workers.

https://github.com/user-attachments/assets/3eaec588-e5a3-46aa-ba02-d9948a071805

## Run locally

### Prerequisites

- **Rust** (stable) with the `wasm32-unknown-unknown` target:
  ```bash
  rustup target add wasm32-unknown-unknown
  ```
- **`wasm-bindgen-cli`** matching the `wasm-bindgen` crate version in `Cargo.lock` (currently `0.2.131`):
  ```bash
  cargo install --locked wasm-bindgen-cli --version 0.2.131
  ```
- **Node.js** 24+ and **pnpm** 10+

### Development server

```bash
cd web
pnpm install
pnpm build:wasm
pnpm dev
```

Open the `localhost` URL printed by Vite (default `http://localhost:5173`). Serve the app over `http://localhost` or HTTPS rather than opening `index.html` via `file://`, as ES module Web Workers, WASM loading, and OPFS `.zip` export require a secure context over HTTP(S).

Re-run `pnpm build:wasm` whenever you change code under `core/` or `wasm/`.

### Production build & preview

```bash
cd web
pnpm build:wasm
pnpm build
pnpm preview
```

## Checks & tests

Run the Rust workspace checks from the repository root:

```bash
cargo fmt --check
cargo test
cargo clippy --all-targets -- -D warnings
```

Run the web checks from `web/`:

```bash
pnpm typecheck
pnpm test
```

`pnpm test` runs both Node unit tests (`pnpm test:unit`) and headless Chromium browser tests (`pnpm test:browser`). Browser tests default to `/usr/bin/google-chrome`; override with `CHROME_PATH` if needed:

```bash
CHROME_PATH=/path/to/chromium pnpm test:browser
```
