import { LinkButton } from "@/components/ui";
import { memberCardHref } from "../model";
/** Confirmed registrations check in with the permanent Member Card; no per-event credential is read here. */
export function PassEntry() {
  return (
    <div className="uss-pass-entry">
      <LinkButton href={memberCardHref} variant="secondary">
        Open Member Card
      </LinkButton>
    </div>
  );
}
