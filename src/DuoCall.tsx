import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ArrowUp, AudioLines, Captions, Keyboard, Mic, MicOff, PhoneOff, Play, Square } from "lucide-react";
import { desktop, native, type DictationPartial } from "./bridge";
import type { DuoProps } from "./Duo";
import { visible, type Duo } from "./companion";
import type { Store } from "./model";
import { Pet, type PetState } from "./Pet";
import { localVoices, naturalVoiceList, speak } from "./speech";

type Prefs = Store["settings"];

function callVoice(duo: Duo, prefs: Prefs) {
  const selection = duo.callVoice ?? prefs.naturalVoice ?? "af_heart";
  const rate = prefs.voiceRate;
  if (selection === "female" || selection === "male") return { kind: selection, system: "", rate } as const;
  if (selection.startsWith("system:"))
    return { kind: prefs.voice ?? "female", system: selection.slice("system:".length), rate } as const;
  const natural = naturalVoiceList.find((v) => v.id === selection);
  return {
    kind: natural?.kind ?? "female",
    natural: natural?.id ?? "af_heart",
    naturalOnly: true,
    rate,
  } as const;
}

export function CallVoicePicker({
  duo,
  prefs,
  change,
  onSettings,
  audition,
}: {
  duo: Duo;
  prefs: Prefs;
  change: (voice?: string) => void;
  onSettings?: () => void;
  audition?: (sample: string) => void;
}) {
  const [installed, setInstalled] = useState(localVoices);
  const [natural, setNatural] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState("");
  const preview = useRef<ReturnType<typeof speak> | null>(null);
  useEffect(() => {
    let mounted = true;
    const refresh = () => setInstalled(localVoices());
    window.speechSynthesis?.addEventListener("voiceschanged", refresh);
    if (desktop)
      void native<boolean>("tts_model_ready")
        .then((ready) => mounted && setNatural(ready))
        .catch(() => {});
    return () => {
      mounted = false;
      window.speechSynthesis?.removeEventListener("voiceschanged", refresh);
      preview.current?.stop();
    };
  }, []);
  const selected = duo.callVoice ?? prefs.naturalVoice ?? "af_heart";
  const selectionUnavailable =
    selected.startsWith("system:") && !installed.some((v) => "system:" + v.voiceURI === selected);
  return (
    <div className="duo-voice-picker">
      <div className="duo-voice-row">
        <select
          aria-label="Call voice"
          value={selected}
          onChange={(event) => {
            preview.current?.stop();
            setProblem("");
            change(event.target.value);
          }}
        >
          {selectionUnavailable && <option value={selected}>Selected voice (unavailable)</option>}
          <optgroup label="System voices">
            <option value="female">Default female</option>
            <option value="male">Default male</option>
            {installed.map((v) => (
              <option key={v.voiceURI} value={"system:" + v.voiceURI}>
                {v.name} · {v.lang}
              </option>
            ))}
          </optgroup>
          {(["American", "British"] as const).map((accent) => (
            <optgroup key={accent} label={accent + " English · Natural"}>
              {naturalVoiceList
                .filter((v) => v.accent === accent)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <button
          className="duo-voice-preview"
          aria-label={playing ? "Stop voice preview" : "Preview voice"}
          onClick={() => {
            if (playing) return preview.current?.stop();
            const sample = `Hi, I’m ${duo.name}. Here’s how I’ll sound on a call.`;
            if (audition) return audition(sample);
            setProblem("");
            setPlaying(true);
            preview.current = speak(sample, {
              ...callVoice(duo, prefs),
              onFail: () =>
                setProblem(
                  natural ? "Couldn’t play this natural voice." : "Download natural voices to hear the preview.",
                ),
              onEnd: () => {
                preview.current = null;
                setPlaying(false);
              },
            });
          }}
        >
          {playing ? <Square className="stop-glyph" fill="currentColor" /> : <Play />}
        </button>
      </div>
      {problem && <small role="status">{problem}</small>}
      {onSettings && desktop && !natural && (
        <button className="duo-voice-settings" onClick={onSettings}>
          Get natural voices
        </button>
      )}
    </div>
  );
}

type Phase = "connecting" | "idle" | "transcribing" | "thinking" | "speaking";
type Input = "mic" | "muted" | "keyboard";
const TURN_SILENCE = 1300;
// A remounted call waits for the previous call to release the microphone.
let released: Promise<unknown> = Promise.resolve();

export function DuoCall(
  p: Pick<DuoProps, "s" | "say" | "patch" | "me" | "openVoiceSettings"> & {
    duo: Duo;
    channel?: { id: string; name: string };
    end: () => void;
  },
) {
  const { duo } = p;
  const [phase, setPhase] = useState<Phase>("connecting");
  const [input, setInput] = useState<Input>(desktop ? "mic" : "keyboard");
  const [heard, setHeard] = useState("");
  const [said, setSaid] = useState("");
  const [typed, setTyped] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [liveMode, setLiveMode] = useState(true);
  const [problem, setProblem] = useState("");
  const [voiceOptions, setVoiceOptions] = useState(false);
  const [speechProblem, setSpeechProblem] = useState(false);
  const [captions, setCaptions] = useState(false);
  const [callChannel] = useState(p.channel);
  const panel = useRef<HTMLElement>(null);
  const latest = useRef(p);
  latest.current = p;
  const alive = useRef(true);
  const currentPhase = useRef<Phase>("connecting");
  const currentInput = useRef<Input>(input);
  const capture = useRef<{ owner: string; start: Promise<boolean>; at: number; ready: boolean } | null>(null);
  const partial = useRef({ text: "", at: 0 });
  const transcribing = useRef<string | null>(null);
  const playback = useRef<(() => void) | null>(null);
  const go = (next: Phase) => {
    currentPhase.current = next;
    setPhase(next);
  };
  const chooseInput = (next: Input) => {
    currentInput.current = next;
    setInput(next);
  };
  const releaseMic = () => {
    const old = capture.current;
    capture.current = null;
    if (old) released = old.start.then(() => native("cancel_recording", { owner: old.owner })).catch(() => {});
  };
  const stopSpeech = () => {
    const stop = playback.current;
    playback.current = null;
    stop?.();
  };
  const startMic = async () => {
    if (!alive.current || currentInput.current !== "mic" || capture.current) return;
    setProblem("");
    go("connecting");
    const owner = crypto.randomUUID();
    const start = released.then(() => {
      if (capture.current?.owner !== owner) throw new Error("Microphone start cancelled.");
      return native<boolean>("start_recording", { owner });
    });
    const recording = { owner, start, at: 0, ready: false };
    capture.current = recording;
    partial.current = { text: "", at: 0 };
    setHeard("");
    try {
      const live = await recording.start;
      if (!alive.current || capture.current !== recording) return;
      recording.ready = true;
      recording.at = Date.now();
      setLiveMode(live);
      go("idle");
    } catch (error) {
      if (!alive.current || capture.current !== recording) return;
      capture.current = null;
      chooseInput("keyboard");
      setProblem(String(error));
      go("idle");
    }
  };
  const ready = () => {
    if (!alive.current) return;
    go("idle");
    if (currentInput.current === "mic") void startMic();
  };
  const talk = (text: string) => {
    if (!text.trim()) return ready();
    go("speaking");
    setSaid(text);
    setSpeechProblem(false);
    let player: ReturnType<typeof speak> | undefined;
    const end = (stop = false) => {
      if (playback.current !== cancel) return;
      playback.current = null;
      clearTimeout(timer);
      if (stop) player?.stop();
      ready();
    };
    const cancel = () => {
      clearTimeout(timer);
      player?.stop();
    };
    const voice = callVoice(latest.current.duo, latest.current.s.settings);
    const timer = window.setTimeout(
      () => end(true),
      4500 + (text.split(/\s+/).length * 520) / Math.max(0.1, voice.rate ?? 1),
    );
    playback.current = cancel;
    try {
      player = speak(text, {
        ...voice,
        onFail: () => setSpeechProblem(true),
        onEnd: () => end(),
      });
    } catch {
      end();
    }
  };
  const answer = async (text: string) => {
    if (!alive.current || currentPhase.current === "thinking") return;
    releaseMic();
    stopSpeech();
    setProblem("");
    setHeard(text);
    go("thinking");
    try {
      const reply = await latest.current.say(text, callChannel?.id);
      if (!alive.current) return;
      if (reply) return talk(visible(reply));
    } catch {
      if (!alive.current) return;
    }
    setProblem("The companion couldn’t reply. Try again when your model is available.");
    go("idle");
    // Leave the error on screen until the next attempt.
    chooseInput("keyboard");
  };
  const finishTurn = async () => {
    const old = capture.current;
    if (!old?.ready) return;
    capture.current = null;
    transcribing.current = old.owner;
    const fallback = partial.current.text.trim();
    go("transcribing");
    try {
      const result = await native<string>("stop_recording", { owner: old.owner });
      if (!alive.current || transcribing.current !== old.owner) return;
      transcribing.current = null;
      const text = result.trim() || fallback;
      if (text) return void answer(text);
      ready();
    } catch (error) {
      if (!alive.current || transcribing.current !== old.owner) return;
      transcribing.current = null;
      setProblem(String(error));
      chooseInput("keyboard");
      go("idle");
    }
  };
  const switchInput = (next: Input) => {
    chooseInput(next);
    releaseMic();
    if (currentPhase.current === "transcribing") {
      transcribing.current = null;
      ready();
    } else if (currentPhase.current === "idle" || currentPhase.current === "connecting") ready();
  };
  const disconnect = () => {
    alive.current = false;
    stopSpeech();
    releaseMic();
  };
  const flow = useRef({ finishTurn, talk, disconnect });
  flow.current = { finishTurn, talk, disconnect };
  useEffect(() => {
    alive.current = true;
    panel.current?.focus({ preventScroll: true });
    const { duo: companion, me } = latest.current;
    flow.current.talk(`Hi${me ? " " + me : ""}, it's ${companion.name}. What's up?`);
    const listener = desktop
      ? listen<DictationPartial>("dictation-partial", (event) => {
          if (!capture.current || event.payload.owner !== capture.current.owner) return;
          const text = event.payload.text;
          if (text === partial.current.text) return;
          partial.current = { text, at: Date.now() };
          setHeard(text);
        })
      : null;
    const clock = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    const silence = window.setInterval(() => {
      const active = capture.current;
      if (!active?.ready) return;
      const now = Date.now();
      if ((partial.current.text.trim() && now - partial.current.at >= TURN_SILENCE) || now - active.at >= 120_000)
        void flow.current.finishTurn();
    }, 200);
    return () => {
      clearInterval(clock);
      clearInterval(silence);
      void listener?.then((off) => off()).catch(() => {});
      flow.current.disconnect();
    };
  }, []);
  const end = () => {
    disconnect();
    p.end();
  };
  const petState: PetState =
    phase === "thinking" ? "reading" : phase === "speaking" ? "review" : input === "muted" ? "sleeping" : "idle";
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const label =
    phase === "speaking"
      ? "Speaking"
      : phase === "thinking"
        ? "Thinking"
        : phase === "transcribing"
          ? "Transcribing"
          : input === "muted"
            ? "Muted"
            : input === "keyboard"
              ? "Text input"
              : phase === "connecting"
                ? "Connecting microphone…"
                : liveMode
                  ? "Listening"
                  : "Recording locally";
  const listening = phase === "idle" && input === "mic";
  return (
    <section
      ref={panel}
      className="duo-call"
      aria-label={"Call with " + duo.name}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          end();
        }
      }}
    >
      <div className="duo-call-summary">
        <div className="duo-call-avatar">
          <Pet kind={duo.pet} size={32} state={petState} interactive={false} />
        </div>
        <div className="duo-call-identity">
          <h2>{duo.name}</h2>
          <div className="duo-call-status">
            <span className="duo-call-signal" data-active={listening || phase === "speaking"} aria-hidden="true" />
            <span role="status">{label}</span>
            {callChannel && <span className="duo-call-channel">#{callChannel.name}</span>}
          </div>
        </div>
        <span className="duo-call-clock" aria-hidden="true">
          {clock}
        </span>
      </div>
      <div className="duo-call-controls">
        {desktop && (
          <button onClick={() => switchInput(input === "mic" ? "muted" : "mic")}>
            {input === "mic" ? <Mic /> : <MicOff />}
            {input === "mic" ? "Mute" : "Unmute"}
          </button>
        )}
        <button className="duo-hangup" onClick={end}>
          <PhoneOff /> End call
        </button>
      </div>
      <div className="duo-call-tools">
        <div className="duo-call-options" role="group" aria-label="Call options">
          {desktop && (
            <button
              title="Type instead"
              aria-label="Type instead"
              aria-pressed={input === "keyboard"}
              onClick={() => switchInput(input === "keyboard" ? "mic" : "keyboard")}
            >
              <Keyboard />
            </button>
          )}
          <button
            title="Captions"
            aria-label="Captions"
            aria-expanded={captions}
            onClick={() => setCaptions((open) => !open)}
          >
            <Captions />
          </button>
          <button
            title="Voice settings"
            aria-label="Voice settings"
            aria-expanded={voiceOptions}
            onClick={() => setVoiceOptions((open) => !open)}
          >
            <AudioLines />
          </button>
        </div>
        {phase === "speaking" && (
          <button
            className="duo-call-turn"
            onClick={() => {
              stopSpeech();
              ready();
            }}
          >
            Interrupt
          </button>
        )}
        {listening && !liveMode && (
          <button className="duo-call-turn" onClick={() => void finishTurn()}>
            Done talking
          </button>
        )}
      </div>
      {input === "keyboard" && (
        <form
          className="duo-call-type"
          onSubmit={(event) => {
            event.preventDefault();
            if (!typed.trim() || phase === "thinking" || phase === "transcribing") return;
            setTyped("");
            void answer(typed.trim());
          }}
        >
          <input
            aria-label="Say something"
            placeholder="Say something…"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button
            type="submit"
            aria-label="Say it"
            disabled={!typed.trim() || phase === "thinking" || phase === "transcribing"}
          >
            <ArrowUp />
          </button>
        </form>
      )}
      {voiceOptions && (
        <CallVoicePicker
          duo={duo}
          prefs={p.s.settings}
          change={(voice) => p.patch((d) => ({ ...d, callVoice: voice }))}
          onSettings={() => {
            end();
            p.openVoiceSettings();
          }}
          audition={(sample) => {
            if (currentPhase.current === "thinking" || currentPhase.current === "transcribing") return;
            releaseMic();
            stopSpeech();
            talk(sample);
          }}
        />
      )}
      {captions && (
        <div className="duo-captions" aria-label="Call captions" aria-live="polite">
          {said && <p>{said}</p>}
          {heard && phase !== "speaking" && <p className="duo-heard">{heard}</p>}
        </div>
      )}
      {speechProblem && (
        <p className="duo-call-problem">
          Natural voice unavailable.{" "}
          <button className="link" onClick={() => setVoiceOptions(true)}>
            Choose voice
          </button>
        </p>
      )}
      {problem && (
        <p className="duo-call-problem" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
