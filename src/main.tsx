import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Editor } from "./editor/editor";
import {
  showError,
  startupOptions,
  type StartupOptions,
} from "./editor/platform";
import { App } from "./ui/App";
import "./styles.css";

const DEFAULT_OPTIONS: StartupOptions = {
  canvasSize: null,
  zoom: null,
  bench: false,
  noise: false,
};

async function start() {
  let options = DEFAULT_OPTIONS;
  try {
    options = await startupOptions();
  } catch (error) {
    await showError("Invalid arguments", String(error));
  }
  const editor = new Editor(options);
  void editor.loadKeymap();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App editor={editor} />
    </StrictMode>,
  );
}

void start();
