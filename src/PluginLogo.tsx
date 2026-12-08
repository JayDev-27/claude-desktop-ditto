import { useState } from "react";
import { anthropicMark, claudeMark, openaiMark } from "./brandMarks";

/**
 * A plugin's real logo: the image the plugin ships, the Claude mark for
 * Anthropic's official marketplace, the OpenAI mark for OpenAI's own plugins,
 * the author's GitHub avatar, their website's icon, or a letter.
 */
export default function PluginLogo({
  name,
  logo,
  marketplace = "",
  developer = "",
  authorUrl,
  brandColor,
  size = 34,
}: {
  name: string;
  logo?: string | null;
  marketplace?: string;
  developer?: string;
  authorUrl?: string | null;
  brandColor?: string | null;
  size?: number;
}) {
  const box = { width: size, height: size };
  const letter = (name.match(/[A-Za-z0-9]/)?.[0] ?? "?").toUpperCase();
  // A logo fetched from the web: the letter shows until it arrives, so a slow network never leaves an empty box.
  const remote = (src: string, check?: (img: HTMLImageElement) => boolean) => (
    <span className="plugin-logo plugin-letter plugin-remote" style={{ ...box, background: brandColor || undefined }}>
      {letter}
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          if (check && !check(e.currentTarget)) return fail();
          e.currentTarget.classList.add("loaded");
        }}
        onError={fail}
      />
    </span>
  );
  // An image that doesn't load (offline, moved) falls back to the letter.
  const [broken, setBroken] = useState(false);
  const fail = () => setBroken(true);
  if (logo && !broken) return <img className="plugin-logo" style={box} src={logo} alt="" onError={fail} />;
  // Anthropic's marketplace also carries partners' plugins (GitHub, Linear,
  // Figma): those show the partner's logo, as Claude's directory does, and
  // only Anthropic's own plugins get the Claude mark.
  const external = /^https:\/\/github\.com\/anthropics\/[^/]+\/tree\/[^/]+\/external_plugins\//i.test(authorUrl ?? "");
  const partner = (!!developer && !/anthropic/i.test(developer)) || external;
  const mark = /anthropic/i.test(developer)
    ? anthropicMark
    : /^claude-plugins-official$|anthropic/i.test(marketplace) && !partner
      ? claudeMark
      : /^openai\b/i.test(developer) || /^openai-bundled$/i.test(marketplace)
        ? openaiMark
        : null;
  if (mark)
    return (
      <span className="plugin-logo plugin-mark" style={box}>
        <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill={mark.color} aria-hidden="true">
          <path d={mark.path} />
        </svg>
      </span>
    );
  const owner = authorUrl?.match(/^https:\/\/github\.com\/([A-Za-z0-9-]+)\/?/)?.[1];
  const gh = owner && !/^anthropics$/i.test(owner) ? owner : undefined;
  if (gh && !broken) return remote("https://github.com/" + gh + ".png?size=" + size * 2);
  // A company's own site icon, as Claude's directory shows for partner plugins.
  // Google answers a missing icon with a 16-pixel globe, which counts as none.
  // With no site of their own, a partner's name is usually its domain
  // (GitHub → github.com); an unknown one falls back to the letter.
  const named = (developer || (external ? name : "")).toLowerCase().replace(/[^a-z0-9]/g, "");
  const site =
    !gh &&
    ((!owner && authorUrl?.match(/^https:\/\/([a-z0-9.-]+\.[a-z]{2,})(?:[/:?#]|$)/i)?.[1]) ||
      ((external || /^claude-plugins-official$/i.test(marketplace)) && partner && named.length > 1 && named.length <= 20
        ? named + ".com"
        : ""));
  if (site && !broken)
    return remote(
      "https://www.google.com/s2/favicons?sz=64&domain=" + site.replace(/^www\./, ""),
      (img) => img.naturalWidth > 16,
    );
  return (
    <span className="plugin-logo plugin-letter" style={{ ...box, background: brandColor || undefined }}>
      {letter}
    </span>
  );
}
