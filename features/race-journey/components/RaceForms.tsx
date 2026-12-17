"use client";
import { useActionState, useState } from "react";
import { Button, Field, Input } from "@/components/ui";
import { addRaceAction, updateRaceAction, withdrawRaceAction, proposeRaceAction, noInstagramAction, type FormState } from "@/lib/races/race-actions";
import { raceMessage } from "@/lib/races/race-errors";
import { splitDuration, formatDistance } from "@/lib/races/race-format";
import type { CatalogCategory, EntryView } from "@/lib/races/race-types";

function FormError({ state }: { state: FormState }) {
  const message = raceMessage(state?.code);
  return message ? <p className="uss-race-error" role="alert">{message}</p> : null;
}

function TargetFields({ state, initial }: { state: FormState; initial?: { kind: string; seconds: number | null } }) {
  const v = state?.values;
  const [kind, setKind] = useState(v?.targetKind ?? initial?.kind ?? "finish_only");
  const d = splitDuration(initial?.seconds ?? null);
  const err = state?.fieldErrors?.target;
  return (
    <fieldset className="uss-race-fieldset" aria-describedby={err ? "target-error" : undefined}>
      <legend>Your target</legend>
      <label className="uss-race-choice"><input type="radio" name="targetKind" value="finish_only" checked={kind === "finish_only"} onChange={() => setKind("finish_only")} /> Just finish</label>
      <label className="uss-race-choice"><input type="radio" name="targetKind" value="duration" checked={kind === "duration"} onChange={() => setKind("duration")} /> Finish time</label>
      {kind === "duration" && (
        <div className="uss-race-duration">
          <label>Hours<input className="uss-control uss-race-num" name="h" inputMode="numeric" maxLength={3} defaultValue={v?.h ?? d.h} /></label>
          <label>Min<input className="uss-control uss-race-num" name="m" inputMode="numeric" maxLength={2} defaultValue={v?.m ?? d.m} /></label>
          <label>Sec<input className="uss-control uss-race-num" name="s" inputMode="numeric" maxLength={2} defaultValue={v?.s ?? d.s} /></label>
        </div>
      )}
      <p className="uss-race-muted">A target is your wish, not a prediction. Pace shown is an average including stops.</p>
      {err && <p id="target-error" className="uss-field-error">{err}</p>}
    </fieldset>
  );
}

function StatusFields({ state, initial }: { state: FormState; initial?: string }) {
  const value = state?.values?.state ?? initial ?? "planning";
  const err = state?.fieldErrors?.state;
  return (
    <fieldset className="uss-race-fieldset">
      <legend>Registration status</legend>
      <label className="uss-race-choice"><input type="radio" name="state" value="planning" defaultChecked={value === "planning"} /> Planning to run</label>
      <label className="uss-race-choice"><input type="radio" name="state" value="registered" defaultChecked={value === "registered"} /> I&apos;ve registered</label>
      <p className="uss-race-muted">Self-reported. USS doesn&apos;t confirm entries with the organiser.</p>
      {err && <p className="uss-field-error">{err}</p>}
    </fieldset>
  );
}

function InterestField({ state, initial }: { state: FormState; initial?: boolean }) {
  const checked = state?.values ? state.values.supportInterest === "on" : Boolean(initial);
  return (
    <label className="uss-race-choice uss-race-interest">
      <input type="checkbox" name="supportInterest" defaultChecked={checked} /> I&apos;m interested in USS race support for this race (optional)
      <span className="uss-race-muted">Only tells the USS team you&apos;re interested. Nothing is shared with partners and no support is promised.</span>
    </label>
  );
}

export function AddEntryForm({ categories }: { categories: CatalogCategory[] }) {
  const [state, action, pending] = useActionState(addRaceAction, null);
  const chosen = state?.values?.categoryId ?? (categories.length === 1 ? categories[0].id : "");
  return (
    <form action={action} className="uss-race-form" noValidate>
      <FormError state={state} />
      <fieldset className="uss-race-fieldset">
        <legend>Category</legend>
        {categories.map((c) => (
          <label key={c.id} className="uss-race-choice">
            <input type="radio" name="categoryId" value={c.id} defaultChecked={chosen === c.id} /> {c.label} · {formatDistance(c.distanceM)} · {c.discipline === "trail" ? "Trail" : "Road"}
          </label>
        ))}
        {state?.fieldErrors?.categoryId && <p className="uss-field-error">{state.fieldErrors.categoryId}</p>}
      </fieldset>
      <StatusFields state={state} />
      <TargetFields state={state} />
      <InterestField state={state} />
      <Button type="submit" loading={pending} loadingLabel="Adding…">Add to My Races</Button>
    </form>
  );
}

export function EditEntryForm({ entry }: { entry: EntryView }) {
  const [state, action, pending] = useActionState(updateRaceAction, null);
  return (
    <form action={action} className="uss-race-form" noValidate>
      <FormError state={state} />
      <input type="hidden" name="entryId" value={entry.id} />
      <input type="hidden" name="version" value={entry.version} />
      <StatusFields state={state} initial={entry.state} />
      <TargetFields state={state} initial={{ kind: entry.targetKind, seconds: entry.targetSeconds }} />
      <InterestField state={state} initial={entry.supportInterest} />
      <Button type="submit" variant="secondary" loading={pending}>Save changes</Button>
    </form>
  );
}

export function WithdrawForm({ entry }: { entry: EntryView }) {
  const [state, action, pending] = useActionState(withdrawRaceAction, null);
  return (
    <form action={action} className="uss-race-form" noValidate>
      <FormError state={state} />
      <input type="hidden" name="entryId" value={entry.id} />
      <input type="hidden" name="version" value={entry.version} />
      <label className="uss-race-choice"><input type="checkbox" name="confirm" value="yes" /> I&apos;m no longer running this race</label>
      {state?.fieldErrors?.confirm && <p className="uss-field-error">{state.fieldErrors.confirm}</p>}
      <p className="uss-race-muted">Your entry is kept in your history as withdrawn. You can add the race again later.</p>
      <Button type="submit" variant="danger" loading={pending} loadingLabel="Withdrawing…">Withdraw from race</Button>
    </form>
  );
}

export function NoInstagramForm({ returnTo }: { returnTo: "add" | "propose" }) {
  const [state, action, pending] = useActionState(noInstagramAction, null);
  return (
    <form action={action} className="uss-race-inline-form">
      <FormError state={state} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <Button type="submit" variant="text" loading={pending}>I don&apos;t have an Instagram account</Button>
    </form>
  );
}

export function ProposeForm() {
  const [state, action, pending] = useActionState(proposeRaceAction, null);
  const v = state?.values ?? {}, e = state?.fieldErrors ?? {};
  return (
    <form action={action} className="uss-race-form" noValidate>
      <FormError state={state} />
      <Field label="Race name" error={e.raceName} required><Input name="raceName" maxLength={160} defaultValue={v.raceName} autoComplete="off" /></Field>
      <div className="uss-race-two">
        <Field label="Race date" hint="Leave empty if not announced yet." error={e.startDate}><Input name="startDate" type="date" defaultValue={v.startDate} /></Field>
        <Field label="City" error={e.city}><Input name="city" maxLength={120} defaultValue={v.city} /></Field>
      </div>
      <div className="uss-race-two">
        <Field label="Category" hint="For example 10K or Half Marathon." error={e.categoryLabel} required><Input name="categoryLabel" maxLength={80} defaultValue={v.categoryLabel} /></Field>
        <Field label="Distance (km)" hint="Half marathon 21.0975, marathon 42.195." error={e.distanceKm} required><Input name="distanceKm" inputMode="decimal" maxLength={11} defaultValue={v.distanceKm} /></Field>
      </div>
      <fieldset className="uss-race-fieldset">
        <legend>Discipline</legend>
        <label className="uss-race-choice"><input type="radio" name="discipline" value="road" defaultChecked={(v.discipline ?? "road") === "road"} /> Road</label>
        <label className="uss-race-choice"><input type="radio" name="discipline" value="trail" defaultChecked={v.discipline === "trail"} /> Trail</label>
        {e.discipline && <p className="uss-field-error">{e.discipline}</p>}
      </fieldset>
      <fieldset className="uss-race-fieldset">
        <legend>Official race link (at least one)</legend>
        <Field label="Official website" hint="https:// link from the organiser." error={e.website}><Input name="website" type="url" inputMode="url" maxLength={2048} defaultValue={v.website} /></Field>
        <Field label="Race Instagram" hint="The race's profile or post, e.g. https://www.instagram.com/racename/" error={e.instagram}><Input name="instagram" type="url" inputMode="url" maxLength={2048} defaultValue={v.instagram} /></Field>
        <p className="uss-race-muted">We never open or download these links on our servers; the USS team reviews them.</p>
      </fieldset>
      <StatusFields state={state} />
      <TargetFields state={state} />
      <InterestField state={state} />
      <Button type="submit" loading={pending} loadingLabel="Sending…">Send for review</Button>
    </form>
  );
}
