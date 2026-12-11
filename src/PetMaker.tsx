import { useState } from "react";
import { Egg, ImagePlus, PawPrint, Trash2, X } from "lucide-react";
import { stream } from "./bridge";
import { activeProvider, type Store } from "./model";
import { Pet, type PetState } from "./Pet";
import {
  accessoryKinds,
  blankDesign,
  designRequest,
  designSystem,
  earKinds,
  markingKinds,
  parseDesign,
  paletteOf,
  tailKinds,
  type PetDesign,
} from "./petDesign";

const previews: [PetState, string][] = [
  ["idle", "Idle"],
  ["running", "Walking"],
  ["cooking", "Cooking"],
  ["browsing", "Browsing"],
  ["reading", "Reading"],
  ["coding", "Coding"],
  ["sleeping", "Sleeping"],
];
const colorFields: [keyof PetDesign, string][] = [
  ["body", "Fur"],
  ["belly", "Belly"],
  ["marking", "Markings"],
  ["accent", "Ears and nose"],
  ["eye", "Eyes"],
  ["outline", "Outline"],
  ["accessoryColor", "Accessory"],
];
const label = (v: string) => v[0].toUpperCase() + v.slice(1);

/**
 * Settings → Mini & Pets → Create a pet. Describe it, optionally add a
 * reference picture, and the chat model designs it; tweak the result by hand
 * or by asking for changes, then save it as one of your pets.
 */
export function PetMaker({
  s,
  editing,
  save,
  remove,
  close,
  hideHeading = false,
}: {
  s: Store;
  editing?: PetDesign;
  save: (d: PetDesign) => void;
  remove?: (d: PetDesign) => void;
  close: () => void;
  hideHeading?: boolean;
}) {
  const [describe, setDescribe] = useState(editing?.prompt ?? "");
  const [image, setImage] = useState<{ name: string; url: string; palette: string[] } | null>(null);
  const [design, setDesign] = useState<PetDesign | undefined>(editing);
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<PetState>("idle");
  const provider = activeProvider(s);
  const model = s.settings.models[provider.id] || "";

  const ask = async (opts: { change?: string }) => {
    if (!model) return setError("Choose a chat model in Settings → Providers first.");
    if (!describe.trim() && !image && !opts.change) return setError("Describe your pet, or add a reference image.");
    setBusy(true);
    setError("");
    const text = designRequest({
      describe,
      change: opts.change,
      current: opts.change ? design : undefined,
      palette: image?.palette,
    });
    const run = (withImage: boolean) => {
      let reply = "";
      return stream(
        "pet-" + Date.now(),
        provider,
        {
          model,
          stream: true,
          messages: [
            { role: "system", content: designSystem },
            {
              role: "user",
              content:
                withImage && image
                  ? [
                      { type: "text", text: text + "\n\nThe reference picture is attached." },
                      { type: "image_url", image_url: { url: image.url } },
                    ]
                  : text,
            },
          ],
        },
        (t) => {
          reply = t;
        },
      ).then(() => reply);
    };
    try {
      // Models that can't see pictures still get its colours, from the palette.
      const reply = await run(true).catch((e) => (image ? run(false) : Promise.reject(e)));
      const next = parseDesign(reply, design ?? blankDesign());
      setDesign({ ...next, prompt: [describe.trim(), opts.change?.trim()].filter(Boolean).join(". ") });
      setChange("");
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };

  const tweak = (p: Partial<PetDesign>) => design && setDesign({ ...design, ...p });

  return (
    <section className="pet-maker" aria-label={editing ? "Edit pet" : "Create a pet"}>
      {!hideHeading && (
        <div className="pet-maker-head">
          <strong>{editing ? "Edit " + editing.name : "Create a pet"}</strong>
          <button className="iconbutton" aria-label="Close pet maker" onClick={close}>
            <X size={15} />
          </button>
        </div>
      )}
      <div className="pet-maker-grid">
        <div className="pet-maker-stage">
          <div className="pet-maker-pet">
            {design ? (
              <Pet key={preview} design={design} state={preview} size={150} />
            ) : (
              <div className="pet-maker-egg" aria-hidden="true">
                <Egg size={26} />
              </div>
            )}
          </div>
          {design && (
            <div className="pet-maker-previews" role="group" aria-label="Preview">
              {previews.map(([id, name]) => (
                <button key={id} className="plain" aria-pressed={preview === id} onClick={() => setPreview(id)}>
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pet-maker-form">
          <label>
            Describe your pet
            <textarea
              autoFocus={hideHeading}
              rows={3}
              value={describe}
              placeholder="A sleepy grey cat with round glasses and a green scarf"
              onChange={(e) => setDescribe(e.target.value)}
            />
          </label>
          <div className="pet-maker-ref">
            {image ? (
              <>
                <img src={image.url} alt={"Reference: " + image.name} />
                <div className="pet-maker-swatches" aria-label="Reference colours">
                  {image.palette.map((c) => (
                    <span key={c} style={{ background: c }} title={c} />
                  ))}
                </div>
                <button className="plain pet-maker-link" onClick={() => setImage(null)}>
                  Remove
                </button>
              </>
            ) : (
              <label className="pet-maker-add">
                <ImagePlus size={15} />
                Add a reference image
                <input
                  className="file-hidden"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  aria-label="Reference image"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (f.size > 8_000_000) return setError("Choose an image under 8 MB.");
                    const url = await new Promise<string>((res, rej) => {
                      const r = new FileReader();
                      r.onload = () => res(String(r.result));
                      r.onerror = () => rej(r.error);
                      r.readAsDataURL(f);
                    });
                    const palette = await paletteOf(url).catch(() => []);
                    setImage({ name: f.name, url, palette });
                  }}
                />
              </label>
            )}
          </div>
          <div className="pet-maker-start actions">
            <button className="primary pet-maker-go" disabled={busy} onClick={() => ask({})}>
              <PawPrint size={14} />
              {busy && !change ? "Creating…" : design ? "Create again" : "Create pet"}
            </button>
            {!design && (
              <button
                disabled={busy}
                onClick={() => {
                  setError("");
                  setDesign(blankDesign());
                }}
              >
                Customize by hand
              </button>
            )}
          </div>
          {error && (
            <p className="pet-maker-error" role="alert">
              {error}
            </p>
          )}
          {design && (
            <>
              <label>
                Name
                <input value={design.name} maxLength={24} onChange={(e) => tweak({ name: e.target.value })} />
              </label>
              <form
                className="pet-maker-change"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (change.trim()) void ask({ change });
                }}
              >
                <input
                  aria-label="Ask for changes"
                  placeholder="Ask for changes: make it orange, add a crown…"
                  value={change}
                  onChange={(e) => setChange(e.target.value)}
                />
                <button disabled={busy || !change.trim()}>{busy && change ? "Updating…" : "Update"}</button>
              </form>
              <details className="pet-maker-tweaks" open>
                <summary>Tweaks</summary>
                <div className="pet-maker-colors">
                  {colorFields.map(([k, name]) => (
                    <label key={k}>
                      <input
                        type="color"
                        aria-label={name + " colour"}
                        value={design[k] as string}
                        onChange={(e) => tweak({ [k]: e.target.value })}
                      />
                      {name}
                    </label>
                  ))}
                </div>
                <div className="pet-maker-parts">
                  {(
                    [
                      ["ears", "Ears", earKinds],
                      ["tail", "Tail", tailKinds],
                      ["markings", "Markings", markingKinds],
                      ["accessory", "Accessory", accessoryKinds],
                    ] as const
                  ).map(([k, name, list]) => (
                    <label key={k}>
                      {name}
                      <select aria-label={name} value={design[k]} onChange={(e) => tweak({ [k]: e.target.value })}>
                        {list.map((v) => (
                          <option key={v} value={v}>
                            {label(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </details>
            </>
          )}
        </div>
      </div>
      <div className="actions end pet-maker-foot">
        {editing && remove && (
          <button className="plain danger-text" onClick={() => remove(editing)}>
            <Trash2 size={13} /> Delete pet
          </button>
        )}
        <span className="spacer" />
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          disabled={!design || !design.name.trim()}
          onClick={() => design && save({ ...design, name: design.name.trim() })}
        >
          Save pet
        </button>
      </div>
    </section>
  );
}
