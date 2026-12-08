import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Globe, Plus, RefreshCw, RotateCw, Square, WifiOff, X } from "lucide-react";
import { native } from "./bridge";
import { IconButton } from "./UI";

type BrowserTab = { id: string; title: string; address: string };
type State = {
  url?: string;
  title?: string;
  back?: boolean;
  forward?: boolean;
  loading?: boolean;
  failure?: string;
  error?: string;
};
const newTab = (): BrowserTab => ({
  id: crypto.randomUUID(),
  title: "New tab",
  address: "",
});
export function BrowserPanel({ visible }: { visible: boolean }) {
  const [tabs, setTabs] = useState<BrowserTab[]>(() => [newTab()]),
    [active, setActive] = useState(0),
    [address, setAddress] = useState(""),
    [state, setState] = useState<State>({});
  const viewport = useRef<HTMLDivElement>(null),
    tabsRef = useRef(tabs),
    selected = tabs[active];
  const blank = !selected.address;
  tabsRef.current = tabs;
  const sync = (value?: State) => {
    if (!value) return;
    setState(value);
    if (value.url) {
      setAddress(value.url);
      const title = value.title || new URL(value.url).hostname;
      setTabs((all) =>
        all.map((tab, i) =>
          i === active && (tab.address !== value.url || tab.title !== title)
            ? { ...tab, address: value.url!, title }
            : tab,
        ),
      );
    }
  };
  useEffect(
    () => () => {
      for (const tab of tabsRef.current)
        void native("browser_control", {
          tabId: tab.id,
          operation: "close",
        }).catch(() => {});
    },
    [],
  );
  const call = async (operation: string, url?: string) =>
    native<State>("browser_control", {
      tabId: selected.id,
      operation,
      address: url,
    });
  useEffect(() => {
    let live = true,
      frame = 0,
      interval = 0;
    const layout = () => {
      const rect = viewport.current?.getBoundingClientRect();
      if (!visible || !rect || !selected) {
        return;
      }
      // A new tab shows Ditto's own start page until you go somewhere.
      if (blank) {
        void native("browser_control", { tabId: selected.id, operation: "hide" }).catch(() => {});
        return;
      }
      void native<State>("browser_control", {
        tabId: selected.id,
        operation: "layout",
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      }).catch((e) => live && setState({ failure: String(e) }));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(layout);
    };
    if (visible) {
      void call("open", selected.address)
        .then((v) => {
          if (live) {
            sync(v);
            schedule();
          }
        })
        .catch((e) => live && setState({ failure: String(e) }));
    } else {
      void native("browser_control", {
        tabId: selected.id,
        operation: "hide",
      }).catch(() => {});
    }
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    const observer = viewport.current ? new ResizeObserver(schedule) : null;
    if (viewport.current) observer?.observe(viewport.current);
    interval = window.setInterval(() => {
      if (visible)
        void call("status")
          .then((v) => live && sync(v))
          .catch(() => {});
    }, 1000);
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      clearInterval(interval);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      observer?.disconnect();
      void native("browser_control", {
        tabId: selected.id,
        operation: "hide",
      }).catch(() => {});
    };
  }, [selected.id, visible, active, blank]);
  useEffect(() => {
    setAddress(selected.address);
  }, [selected.id]);
  const navigate = async () => {
    let url = address.trim();
    if (!url) return;
    if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(url)) url = "https://" + url;
    setAddress(url);
    const result = await call("navigate", url);
    if (result?.error) {
      setState(result);
      return;
    }
    setTabs((all) =>
      all.map((tab, i) => (i === active ? { ...tab, address: url, title: new URL(url).hostname } : tab)),
    );
    sync(result);
  };
  const action = async (op: string) => {
    const result = await call(op);
    sync(result);
  };
  const addTab = () => {
    const tab = newTab();
    setTabs((v) => [...v, tab]);
    setActive(tabs.length);
  };
  const closeTab = (index: number) => {
    const id = tabs[index].id;
    void native("browser_control", { tabId: id, operation: "close" }).catch(() => {});
    const rest = tabs.filter((_, i) => i !== index);
    if (!rest.length) {
      setTabs([newTab()]);
      setActive(0);
    } else {
      setTabs(rest);
      setActive(Math.max(0, index - (index === active ? 1 : 0)));
    }
  };
  return (
    <section className="embedded-browser" aria-label="Browser" hidden={!visible}>
      <div className="browser-tabs">
        {tabs.map((tab, i) => (
          <div className={"browser-tab " + (i === active ? "current" : "")} key={tab.id}>
            <button className="browser-tab-select" onClick={() => setActive(i)} title={tab.address || "New tab"}>
              <Globe />
              <span>{tab.title}</span>
            </button>
            <IconButton label={"Close tab " + tab.title} onClick={() => closeTab(i)}>
              <X />
            </IconButton>
          </div>
        ))}
        <IconButton label="New tab" onClick={addTab}>
          <Plus />
        </IconButton>
      </div>
      <div className="browser-toolbar">
        <IconButton label="Back" disabled={!state.back} onClick={() => void action("back")}>
          <ArrowLeft />
        </IconButton>
        <IconButton label="Forward" disabled={!state.forward} onClick={() => void action("forward")}>
          <ArrowRight />
        </IconButton>
        <IconButton
          label={state.loading ? "Stop loading" : "Reload"}
          onClick={() => void action(state.loading ? "stop" : "reload")}
        >
          {state.loading ? <Square /> : <RefreshCw />}
        </IconButton>
        <form
          className="browser-address"
          onSubmit={(e) => {
            e.preventDefault();
            void navigate();
          }}
        >
          <Globe />
          <input
            aria-label="Page URL"
            placeholder="Type a URL"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <button aria-label="Go to address" type="submit">
            <ArrowRight />
          </button>
        </form>
      </div>
      {state.failure || state.error ? (
        <div className="browser-notice">
          <WifiOff />
          <strong>Page unavailable</strong>
          <span>{state.error || state.failure}</span>
          <button onClick={() => void navigate()}>
            Try again <RotateCw />
          </button>
        </div>
      ) : null}
      <div
        ref={viewport}
        className={"browser-viewport" + (blank ? " blank" : "")}
        data-browser-tab-id={selected.id}
        aria-label={selected.title}
      >
        {blank && (
          <div className="browser-start">
            <Globe />
            <strong>New tab</strong>
            <span>Type an address above to open a page here, beside your session.</span>
          </div>
        )}
      </div>
    </section>
  );
}
