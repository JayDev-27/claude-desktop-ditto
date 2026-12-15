import { useCallback, useEffect, useRef, useState } from "react";
import { AppWindow, ExternalLink, House, Link2, Moon, Power, Smartphone, Sun, ZoomIn, ZoomOut } from "lucide-react";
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
    [text, setText] = useState(""),
    // The phone's size, like Claude's zoom buttons: fit the panel, or a fixed scale.
    [zoom, setZoom] = useState<"fit" | number>("fit");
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
  // Claude's empty states sit inside the phone itself, with one clear action.
  const intro = (title: string, body: React.ReactNode, action: React.ReactNode) => (
    <div className="sim-panel" role="region" aria-label="iOS Simulator">
      <div className="sim-stage">
        <div className="sim-phone">
          <div className="sim-glass sim-intro">
            <span className="sim-intro-icon">
              <Smartphone />
            </span>
            <b>{title}</b>
            <div className="sim-intro-body">{body}</div>
            <div className="sim-intro-actions">{action}</div>
          </div>
        </div>
      </div>
    </div>
  );
  if (error)
    return intro(
      /Mac/.test(error) ? "iOS Simulator needs a Mac" : "Set up the iOS Simulator",
      /Xcode/.test(error) ? (
        <>
          <p>Watch Ditto test your app. The simulator needs Xcode, Apple's free app.</p>
          <small>{error}</small>
        </>
      ) : (
        <p>{error}</p>
      ),
      <>
        {/Xcode/.test(error) && (
          <button
            className="sim-pill"
            onClick={() => void native("open_link", { url: "https://apps.apple.com/app/xcode/id497799835" }).catch(say)}
          >
            Get Xcode
          </button>
        )}
        <button className="sim-link" onClick={() => void load()}>
          Check again
        </button>
      </>,
    );
  if (!devices) return <small className="sim-panel muted">Looking for simulators…</small>;
  if (!devices.length)
    return intro(
      "No simulators yet",
      <p>Add one in Xcode under Window → Devices and Simulators, then check again.</p>,
      <button className="sim-pill" onClick={() => void load()}>
        Check again
      </button>,
    );
  const width = zoom === "fit" ? undefined : Math.round(300 * zoom);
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
        <span className="sim-zoom" role="group" aria-label="Zoom">
          <IconButton
            label="Zoom out"
            onClick={() => setZoom((z) => Math.max(0.5, Math.round(((z === "fit" ? 1 : z) - 0.25) * 4) / 4))}
          >
            <ZoomOut />
          </IconButton>
          <IconButton label="Fit to panel" active={zoom === "fit"} onClick={() => setZoom("fit")}>
            <FitIcon />
          </IconButton>
          <IconButton label="Actual size" active={zoom === 1} onClick={() => setZoom(1)}>
            <OneIcon />
          </IconButton>
          <IconButton
            label="Zoom in"
            onClick={() => setZoom((z) => Math.min(2, Math.round(((z === "fit" ? 1 : z) + 0.25) * 4) / 4))}
          >
            <ZoomIn />
          </IconButton>
        </span>
      </div>
      {booted ? (
        <>
          <div className="sim-stage">
            <div className="sim-phone" style={width ? { width } : undefined}>
              <div className="sim-glass sim-screen">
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
            </div>
          </div>
          <div className="sim-tools" role="toolbar" aria-label="Simulator controls">
            <IconButton label="Home" onClick={() => void run("", "sim_input", { button: "home" })}>
              <House />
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
            <IconButton label="Open in Simulator" onClick={() => void run("", "sim_show")}>
              <ExternalLink />
            </IconButton>
            <IconButton label="Shut down" onClick={() => void power()}>
              <Power />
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
        <div className="sim-stage">
          <div className="sim-phone" style={width ? { width } : undefined}>
            <div className="sim-glass sim-intro sim-off">
              <span className="sim-intro-icon">
                <Smartphone />
              </span>
              <b>Watch Ditto test your app</b>
              <div className="sim-intro-body">
                <p>{device?.name} is off. Boot it to see and use it here while Ditto works on your app.</p>
              </div>
              <div className="sim-intro-actions">
                <button className="sim-pill" onClick={() => void power()} disabled={!!busy}>
                  Boot {device?.name}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {busy && <small className="muted sim-busy">{busy}</small>}
    </div>
  );
}

/** Claude's "fit" zoom: a magnifier around a dotted square. */
function FitIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7.5" />
      <path d="m20.5 20.5-4-4M8.5 9.5v-1h1M12.5 8.5h1v1M13.5 12.5v1h-1M9.5 13.5h-1v-1" />
    </svg>
  );
}
/** Claude's "actual size" zoom: a magnifier with a 1. */
function OneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7.5" />
      <path d="m20.5 20.5-4-4M10 9.5l1.5-1.5v6" />
    </svg>
  );
}
