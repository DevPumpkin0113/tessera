# tessera

[한국어](README.ko.md)

A personal pixel art editor for Windows, built with Tauri 2 (React + TypeScript UI, Rust for file I/O). It is written mostly by AI coding agents and comes with a headless CLI so agents can draw and edit sprites too.

tessera is an independent project. It is not affiliated with or endorsed by Aseprite or Igara Studio. It reads and writes `.aseprite` files based on the public file format specification, and its default shortcuts follow Aseprite's so that both feel the same. No Aseprite source code or assets are used.

## Features

- Tools: move, rectangle select, lasso, magic wand, pencil, eraser, fill, eyedropper, line, rectangle, ellipse, text, hand
- Selection transforms (flip, rotate, scale), layers (lock, reorder, merge, flatten), frames with thumbnails, playback and onion skin
- HSV color picker and palette editing, pixel grid and tile grid (square and isometric)
- `.aseprite` open and save, PNG open and export
- Copy and paste images with other apps, paste as a new sprite, drop image files onto the canvas
- Folder projects with a file panel and tabs, reloads files changed outside the app
- Floating preview window, pen and touch input (two-finger pan and zoom)
- `tessera` CLI for agents: edit ops in JSON, previews, sprite sheet export, text dumps, and live editing of the document open in the app (`@live`)

Plans and the feature gap with Aseprite are tracked in [docs/aseprite-behavior.md](docs/aseprite-behavior.md) (Korean).

## Install

Download the Windows installer (`tessera_<version>_x64-setup.exe`) from [Releases](https://github.com/DevPumpkin0113/tessera/releases). The app checks for new versions in File → Settings and updates itself.

## Build

Requirements: Node.js 20.6+, Rust (the toolchain is pinned by `rust-toolchain.toml`), and the Tauri 2 prerequisites for Windows (Visual Studio Build Tools with the C++ workload, WebView2).

```sh
npm install
npm run dev:desktop      # run the app in development
npm run build:desktop    # build the app
npm run check            # types, lint, tests, formatting, clippy, Rust tests
```

The CLI: `npm run -s tessera -- help`.

## License

[MIT](LICENSE)
