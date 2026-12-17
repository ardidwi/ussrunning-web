import type { ReactNode } from "react";
import { HerCopy } from "./member-theme";

/**
 * Member page title: kicker + h1 (+ optional note). Classic USS renders the same words on one line, exactly as before.
 * USS HER (brief p. 7 prototype) puts `accent` on its own magenta line and shows a decorative "HER EDITION" sticker
 * and the note. HER-only pieces are hidden in Classic by CSS and never carry information of their own.
 */
type TitleCopy = { title: ReactNode; accent?: ReactNode; note?: string };

function Headline({ title, accent }: TitleCopy) {
  return (
    <h1 className="uss-her-headline">
      {title}
      {accent && <>{" "}<span className="uss-her-headline-accent">{accent}</span></>}
    </h1>
  );
}

/**
 * `her` (optional) is the USS HER headline/supporting line from docs/design/USS-HER-PAGE-SPECS.md; Classic always
 * renders `title`/`accent` exactly as before. Without `her`, HER shows the Classic words in the two-colour treatment.
 */
export function PageTitle({ kicker, title, accent, note, her }: TitleCopy & { kicker: string; her?: TitleCopy }) {
  return (
    <div className="uss-page-title">
      <p className="uss-member-kicker">
        {kicker}
        <span className="uss-her-only uss-her-sticker" aria-hidden="true">HER EDITION ✦</span>
      </p>
      <HerCopy classic={<Headline title={title} accent={accent} />} her={<Headline {...(her ?? { title, accent })} />} />
      {(her?.note ?? note) && <p className="uss-her-only uss-her-note">{her?.note ?? note}</p>}
    </div>
  );
}

/** Decorative flower art (GPT's original public/her assets via CSS). HER only, hidden from assistive tech. */
export function HerBloom({ tone, className = "" }: { tone: "magenta" | "pink" | "lilac" | "lemon"; className?: string }) {
  return <span className={`uss-her-only uss-her-bloom uss-her-bloom-${tone} ${className}`} aria-hidden="true" />;
}
