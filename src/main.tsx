import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadStore } from "./bridge";
import { PetWindow } from "./Pet";
import "./style.css";
const root = createRoot(document.getElementById("root")!);
const pet = new URLSearchParams(location.search).get("pet");
if (pet) root.render(<PetWindow kind={pet} />);
else
  loadStore()
    .then((initial) => root.render(<App initial={initial} />))
    .catch((e) =>
      root.render(
        <section className="form">
          <h1>Could not open the workspace</h1>
          <p>{String(e)}</p>
          <button onClick={() => location.reload()}>Retry</button>
        </section>,
      ),
    );
