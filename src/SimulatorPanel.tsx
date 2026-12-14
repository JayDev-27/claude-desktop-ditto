import { useCallback, useEffect, useRef, useState } from "react";
import { AppWindow, Circle, ExternalLink, Link2, Moon, Power, RefreshCw, Smartphone, Sun } from "lucide-react";
import { native } from "./bridge";
import { IconButton } from "./UI";

type Device = { udid: string; name: string; state: string; runtime: string };

/** How often the live view refreshes while the panel is on screen. */
const FRAME_MS = 700;

/**
 * Claude Code's iOS Simulator panel: choose a simulator, boot it, and watch and
 * use it beside the session. Needs Xcode; taps and typing also need idb.
 */
export function SimulatorPanel({ visible, notify }: { visible: boolean; notify?: (s: string) => void }) {
  const [devices, setDevices] = useState<Device[] | null>(null),
    [error, setError] = useState(""),
    [udid, setUdid] = useState(""),
    [frame, setFrame] = useState(""),
    [busy, setBusy] = useState(""),
    [dark, setDark] = useState(false),
    [url, setUrl] = useState(""),
    [text, setText] = useState("");
  const live = useRef(true);
  const device = devices?.find((d) => d.udid === udid);
  const booted = device?.state === "Booted";
  const say = (e: unknown) => notify?.(String(e));

  const load = useCallback(async () => {
    setError("");
    try {
      const list = await native<Device[]>("sim_devices");
      setDevices(list);
      setUdid((u) => (list.some((d) => d.udid === u) ? u : (list[0]?.udid ?? "")));
    } catch (e) {
      setDevices(null);
      setError(String(e));
    }
  }, []);
  useEffect(() => {
    if (visible && !devices && !error) void load();
  }, [visible, devices, error, load]);

  // The live view: a fresh screenshot every moment while the panel shows.
  useEffect(() => {
    live.current = true;
    if (!visible || !booted) {
      setFrame("");
      return;
    }
    let timer = 0;
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const shot = await native<string>("sim_screenshot", { udid });
          if (live.current) setFrame(shot);
        } catch {
          /* The next frame tries again. */
        }
      }
      if (live.current) timer = window.setTimeout(tick, FRAME_MS);
    };
    void tick();
    return () => {
      live.current = false;
      clearTimeout(timer);
    };
  }, [visible, booted, udid]);

  const run = async (label: string, cmd: string, args: Record<string, unknown> = {}) => {
    setBusy(label);
    try {
      return await native(cmd, { udid, ...args });
    } catch (e) {
      say(e);
    } finally {
      setBusy("");
    }
  };
  const power = async () => {
    await run(booted ? "Shutting down…" : "Booting…", booted ? "sim_shutdown" : "sim_boot");
    await load();
  };

  if (!visible) return null;
  if (error)
    return (
      <div className="sim-panel sim-empty" role="region" aria-label="iOS Simulator">
        <Smartphone />
        <b>{/Mac/.test(error) ? "iOS Simulator needs a Mac" : "Set up the iOS Simulator"}</b>
        <p className="muted">{error}</p>
        <button onClick={() => void load()}>
          <RefreshCw />
          Check again
        </button>
      </div>
    );
  if (!devices) return <small className="sim-panel muted">Looking for simulators…</small>;
  if (!devices.length)
    return (
      <div className="sim-panel sim-empty" role="region" aria-label="iOS Simulator">
        <Smartphone />
        <b>No simulators yet</b>
        <p className="muted">Add one in Xcode under Window → Devices and Simulators, then check again.</p>
        <button onClick={() => void load()}>
          <RefreshCw />
          Check again
        </button>
      </div>
    );
  return (
    <div className="sim-panel" role="region" aria-label="iOS Simulator">
      <div className="sim-bar">
        <select aria-label="Simulator" value={udid} onChange={(e) => setUdid(e.target.value)}>
          {devices.map((d) => (
            <option key={d.udid} value={d.udid}>
              {d.name} · {d.runtime}
              {d.state === "Booted" ? " · On" : ""}
            </option>
          ))}
        </select>
        <IconButton label={booted ? "Shut down" : "Boot"} active={booted} onClick={() => void power()}>
          <Power />
        </IconButton>
        <IconButton label="Open in Simulator" onClick={() => void run("", "sim_show")}>
          <ExternalLink />
        </IconButton>
      </div>
      {booted ? (
        <>
          <div className="sim-screen">
            {frame ? (
              <img
                src={frame}
                alt={(device?.name ?? "Simulator") + " screen"}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  void native("sim_tap", {
                    udid,
                    x: (e.clientX - r.left) / r.width,
                    y: (e.clientY - r.top) / r.height,
                  }).catch(say);
                }}
              />
            ) : (
              <small className="muted">Starting the screen…</small>
            )}
          </div>
          <div className="sim-tools" role="toolbar" aria-label="Simulator controls">
            <IconButton label="Home" onClick={() => void run("", "sim_input", { button: "home" })}>
              <Circle />
            </IconButton>
            <IconButton
              label={dark ? "Light appearance" : "Dark appearance"}
              onClick={async () => {
                await run("", "sim_appearance", { dark: !dark });
                setDark(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </IconButton>
            <IconButton
              label="Install and run an app"
              onClick={async () => {
                const id = await run("Installing…", "sim_install", { path: null });
                if (id) notify?.("Started " + id);
              }}
            >
              <AppWindow />
            </IconButton>
          </div>
          <form
            className="sim-field"
            onSubmit={(e) => {
              e.preventDefault();
              if (!url.trim()) return;
              void run("Opening…", "sim_open_url", { url }).then(() => setUrl(""));
            }}
          >
            <Link2 />
            <input
              aria-label="Open a URL in the simulator"
              placeholder="Open a URL or deep link"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </form>
          <form
            className="sim-field"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text) return;
              void run("", "sim_input", { text }).then(() => setText(""));
            }}
          >
            <input
              aria-label="Type into the simulator"
              placeholder="Type into the app, then press Return"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </form>
        </>
      ) : (
        <div className="sim-off">
          <Smartphone />
          <p className="muted">{device?.name} is off. Boot it to see and use it here while Claude works on your app.</p>
          <button className="primary" onClick={() => void power()} disabled={!!busy}>
            <Power />
            Boot {device?.name}
          </button>
        </div>
      )}
      {busy && <small className="muted sim-busy">{busy}</small>}
    </div>
  );
}
