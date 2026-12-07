import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    // Read aloud runs its speech model natively in Rust; the web view only needs
    // the tokenizer, so the 21 MB WebAssembly runtime is left out of the app.
    alias: { "onnxruntime-web": "onnxruntime-common" },
  },
});
