import { createRoot } from "react-dom/client";
import { QuickWritePill } from "./QuickWritePill";
import { App } from "./App";
import { loadStore } from "./bridge";
import { PetWindow } from "./Pet";
import { QuickEntry } from "./QuickEntry";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css";
import "@fontsource/opendyslexic/400.css";
import "@fontsource/opendyslexic/400-italic.css";
import "@fontsource/opendyslexic/700.css";
import "@fontsource/opendyslexic/700-italic.css";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import "./style.css";
const root = createRoot(document.getElementById("root")!);
const params = new URLSearchParams(location.search);
const pet = params.get("pet");
const session = params.get("session");
// The URL only picks a session; everything after uses the stored thread itself.
const sessionThread = <T extends { id: string }>(threads: T[]) =>
  session ? threads.find((t) => t.id === session) : undefined;
if (import.meta.env.DEV && params.get("selftest")) {
  const folder = params.get("selftest")!;
  setTimeout(() => void import("./selftest").then((m) => m.selftest(folder)), 3000);
}
if (pet) root.render(<PetWindow kind={pet} />);
else if (params.get("quick")) root.render(<QuickEntry />);
else if (params.get("pill")) root.render(<QuickWritePill />);
else
  loadStore()
    .then((initial) => {
      const thread = sessionThread(initial.threads);
      root.render(
        <App
          initial={thread ? { ...initial, active: thread.id, mode: thread.mode, root: thread.root } : initial}
          windowSession={thread ? thread.id : session === null ? null : "missing"}
        />,
      );
    })
    .catch((e) =>
      root.render(
        <section className="form">
          <h1>Could not open the workspace</h1>
          <p>{String(e)}</p>
          <button onClick={() => location.reload()}>Retry</button>
        </section>,
      ),
    );
