import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  // About Ditto shows the version from package.json.
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
  resolve: {
    // Read aloud runs its speech model natively in Rust; the web view only needs
    // the tokenizer, so the 21 MB WebAssembly runtime is left out of the app.
    alias: { "onnxruntime-web": "onnxruntime-common" },
  },
});
