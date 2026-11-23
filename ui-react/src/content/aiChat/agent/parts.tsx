import { XbotBadge, XbotBadgeKind, XbotDelta, XbotRefLabel, XbotStatusPalette, XbotWindowLabel } from "@dto/pyxbot-agent.dto";
import { Tag } from "antd";
import { useTheme } from "src/theme/ThemeProvider";
import { createContext, FC, Fragment, KeyboardEvent, MouseEvent, ReactNode, useContext } from "react";
import { LuTriangleAlert } from "react-icons/lu";
import { useHref, useInRouterContext } from "react-router";
import { humanKindPlatform, statusColor } from "./format";
import { XbotOnOpenLink } from "./host";

/** Small pieces several blocks draw the same way. */

// A window every part of an answer shares is said once, at the answer's top;
// the parts then leave it out. The answer provides it (XbotAnswer.tsx), a part reads it with useSaidWindow().

export const SaidWindowContext = createContext<string | null>(null);

/** The window the answer already said at its top, so a part leaves it out; null when it said none. */
export function useSaidWindow(): string | null {
  return useContext(SaidWindowContext);
}

/** A part's window, or "" when the answer has said it already. */
export function unsaid(label: string | null | undefined, said: string | null): string {
  const own = (label ?? "").trim();
  return own === said?.trim() ? "" : own;
}

/** Control characters and whitespace but a plain space: a browser drops a tab or a line break from an address ("/\t/host" is
 * "//host"), and encodes a plain space (one NG item id holds one). */
const NOT_IN_PATH = /\p{C}|(?! )\p{Z}/u;

/**
 * A path inside this XorMon, or null. An NG link in a block is always such a path: it starts with "/", its second
 * character is neither "/" nor "\\" (a browser takes "//host" and "/\\host" to another site), and it holds no
 * whitespace or control character. The chat sends only such paths by the same rule (compose/links.py in_app_path).
 */
export function inAppPath(path: string | null | undefined): string | null {
  const given = typeof path === "string" ? path : "";
  return given.startsWith("/") && given[1] !== "/" && given[1] !== "\\" && !NOT_IN_PATH.test(given) ? given : null;
}

function plainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

// Plain click opens in-app; a modifier key keeps the browser's normal link behavior.
export const NgLink: FC<{
  path: string | null | undefined;
  onOpen?: XbotOnOpenLink;
  className?: string;
  /** -1 keeps a link the mouse reaches out of the Tab order (a heatmap's hundreds of squares). */
  tabIndex?: number;
  children: ReactNode;
}> = ({ path, onOpen, className, tabIndex, children }) => {
  const inRouter = useInRouterContext();
  const target = inAppPath(path);
  if (!target) {
    return <span className={className}>{children}</span>;
  }
  return inRouter
    ? <RoutedLink target={target} onOpen={onOpen} className={className} tabIndex={tabIndex}>{children}</RoutedLink>
    : <PageLink href={target} target={target} onOpen={onOpen} className={className} tabIndex={tabIndex}>{children}</PageLink>;
};

/** In the app: the address the browser opens (a new tab, a copied link) carries the prefix XorMon runs under. */
const RoutedLink: FC<{ target: string; onOpen?: XbotOnOpenLink; className?: string; tabIndex?: number; children: ReactNode }> = ({
  target, ...link
}) => {
  const href = useHref(target);
  return <PageLink href={href} target={target} {...link} />;
};

/** `target` is the page within XorMon the chat opens on a plain click; `href` is what the browser opens. */
export const PageLink: FC<{ href: string; target: string; onOpen?: XbotOnOpenLink; className?: string; tabIndex?: number; children: ReactNode }> = ({
  href, target, onOpen, className, tabIndex, children,
}) => {
  const open = onOpen
    ? (event: MouseEvent<HTMLAnchorElement>) => {
      if (plainClick(event)) {
        event.preventDefault();
        onOpen(target);
      }
    }
    : undefined;
  return <a className={className} href={href} onClick={open} tabIndex={tabIndex}>{children}</a>;
};

/**
 * Keyboard use for a part that acts on a click but is no button (a legend's square, a sortable column's head, a
 * range's bar): it is reached with Tab, and Enter or Space press it. Nothing when it does not act.
 */
export function pressable(onPress: (() => void) | undefined): { tabIndex?: number; onKeyDown?: (event: KeyboardEvent) => void } {
  if (!onPress) {
    return {};
  }
  return {
    tabIndex: 0,
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onPress();
      }
    },
  };
}

/** A link out of XorMon (a documentation page); only http and https are links at all. */
export const OutLink: FC<{ url: string | null | undefined; children: ReactNode }> = ({ url, children }) => {
  const href = (url || "").trim();
  if (!href.startsWith("https://") && !href.startsWith("http://")) {
    return <span>{children}</span>;
  }
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
};

// Links via NG's own page path, never a constructed id-based link.
export const SubjectName: FC<{ subject: XbotRefLabel | null | undefined; onOpen?: XbotOnOpenLink }> = ({ subject, onOpen }) => {
  // the kind as the menu names it: "VMware VM"
  if (!subject) {
    return null;
  }
  const what = humanKindPlatform(subject);
  return <span className="xm-xbot-subject">
    <NgLink path={subject.link} onOpen={onOpen} className="xm-xbot-subject-name">{subject.label}</NgLink>
    {what ? <span className="xm-xbot-muted">{what}</span> : null}
  </span>;
};

/** The window a fact covers; a window the user did not say is marked as assumed. */
export const WindowText: FC<{ window: XbotWindowLabel | null | undefined }> = ({ window }) => {
  // the answer said the window once at its top when every part shares it (SaidWindowContext)
  const said = useSaidWindow();
  if (!window || (said && !unsaid(window.label, said))) {
    return null;
  }
  return <span className="xm-xbot-window">
    <span>{window.label}</span>
    {window.assumed ? <span className="xm-xbot-assumed" title="Not said in the question; a default was used.">assumed</span> : null}
  </span>;
};

// `label` overrides the shown text for a typed cell that already has words of its own.
export const StatusWord: FC<{
  word: string | null | undefined;
  palette: XbotStatusPalette | null | undefined;
  label?: string;
}> = ({ word, palette, label }) => {
  // Coloured by the theme that is on, as an input, so a light/dark switch repaints the dot.
  const themeDark = useTheme().theme.name === "dark";
  if (!word) {
    return null;
  }
  const color = statusColor(word, palette, themeDark);
  return <span className="xm-xbot-status" data-state={word.toLowerCase()}>
    {color ? <span className="xm-xbot-status-dot" style={{ backgroundColor: color }} aria-hidden="true" /> : null}
    <span>{label || word}</span>
  </span>;
};

const ARROW: Record<XbotDelta["direction"], string> = { up: "↑", down: "↓", flat: "→" };

export const DeltaText: FC<{ delta: XbotDelta | null | undefined }> = ({ delta }) => {
  if (!delta?.text) {
    return null;
  }
  return <span className={`xm-xbot-delta xm-xbot-delta-${delta.direction}`}>
    <span aria-hidden="true">{ARROW[delta.direction] ?? ""}</span>
    <span>{delta.text}</span>
  </span>;
};

const BADGE_COLOR: Record<XbotBadgeKind, string> = {
  alerts: "red",
  threshold: "volcano",
  note: "default",
  reloaded: "cyan",
  assumed: "blue",
  stale: "gold",
  partial: "orange",
};

const BADGE_MEANING: Record<XbotBadgeKind, string> = {
  alerts: "Alerts",
  threshold: "Threshold",
  note: "Note",
  reloaded: "Read again after the earlier data expired",
  assumed: "A default stood in for something the question did not say",
  stale: "Older than the freshness limit, or without a time",
  partial: "Something named in the question is not answered here",
};

const QUIET_MARK: Partial<Record<XbotBadgeKind, string>> = { assumed: "Assumed:" };

// The badges are sorted by what the reader does with them: what is to be dealt
// with (alerts, a threshold) stays a coloured tag above the data; how to read the answer (a part missing, old
// or read again) is one quiet line with a warning mark above it; explanations go under the data as notes.
const ACT_BADGES: readonly XbotBadgeKind[] = ["alerts", "threshold"];
const CAVEAT_BADGES: readonly XbotBadgeKind[] = ["partial", "stale"];
// "Read again after the earlier data expired" says how the answer was made, not how to read it: a note.
const NOTE_BADGES: readonly XbotBadgeKind[] = ["note", "assumed", "reloaded"];

/** Above the data: the tags to act on and one line of caveats. */
export const BadgeLead: FC<{ badges: XbotBadge[] }> = ({ badges }) => {
  const shown = badges.filter((badge) => typeof badge?.text === "string" && badge.text);
  const act = shown.filter((badge) => ACT_BADGES.includes(badge.kind));
  const caveats = shown.filter((badge) => CAVEAT_BADGES.includes(badge.kind));
  if (!act.length && !caveats.length) {
    return null;
  }
  return <>
    {act.length ? <BadgeTags badges={act} /> : null}
    {caveats.length ? <div className="xm-xbot-caveats">
      <LuTriangleAlert aria-hidden="true" className="xm-xbot-caveats-mark" />
      <span>
        {caveats.map((badge, index) => <Fragment key={`${badge.kind}-${index}`}>
          {index ? <span aria-hidden="true">{" · "}</span> : null}
          <span title={BADGE_MEANING[badge.kind] ?? undefined} data-badge={badge.kind}>{badge.text}</span>
        </Fragment>)}
      </span>
    </div> : null}
  </>;
};

/** Under the data: what the answer explains about itself (what was shown, what was assumed, what was read again). */
export const BadgeNotes: FC<{ badges: XbotBadge[] }> = ({ badges }) => {
  const notes = badges.filter((badge) => typeof badge?.text === "string" && badge.text && NOTE_BADGES.includes(badge.kind));
  if (!notes.length) {
    return null;
  }
  return <div className="xm-xbot-notes">
    {notes.map((badge, index) => (
      <div key={`${badge.kind}-${index}`} title={BADGE_MEANING[badge.kind] ?? undefined} data-badge={badge.kind}>
        {QUIET_MARK[badge.kind] ? <span className="xm-xbot-note-mark">{`${QUIET_MARK[badge.kind]} `}</span> : null}
        {badge.text}
      </div>
    ))}
  </div>;
};

const BadgeTags: FC<{ badges: XbotBadge[] }> = ({ badges }) => (
  <div className="xm-xbot-badges">
    {badges.map((badge, index) => (
      <Tag
        key={`${badge.kind}-${index}`}
        color={BADGE_COLOR[badge.kind] ?? "default"}
        title={BADGE_MEANING[badge.kind] ?? undefined}
        data-badge={badge.kind}
      >{badge.text}</Tag>
    ))}
  </div>
);
