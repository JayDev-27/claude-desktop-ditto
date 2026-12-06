import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadStore } from "./bridge";
import { PetWindow } from "./Pet";
import { QuickEntry } from "./QuickEntry";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import "./style.css";
const root = createRoot(document.getElementById("root")!);
const params = new URLSearchParams(location.search);
const pet = params.get("pet");
const session = params.get("session");
if (pet) root.render(<PetWindow kind={pet} />);
else if (params.get("quick")) root.render(<QuickEntry />);
else
  loadStore()
    .then((initial) =>
      root.render(
        <App
          initial={
            session && initial.threads.some((t) => t.id === session)
              ? {
                  ...initial,
                  active: session,
                  mode: initial.threads.find((t) => t.id === session)!.mode,
                  root: initial.threads.find((t) => t.id === session)!.root,
                }
              : initial
          }
          windowSession={session}
        />,
      ),
    )
    .catch((e) =>
      root.render(
        <section className="form">
          <h1>Could not open the workspace</h1>
          <p>{String(e)}</p>
          <button onClick={() => location.reload()}>Retry</button>
        </section>,
      ),
    );
