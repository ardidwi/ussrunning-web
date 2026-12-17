# Add to Calendar - golden fixture oracle (documentation only)

Owner master brief pp. 7-8, 10, 17 Dec 2026; main `a6ce1a3be3fa24164818d2e7b6dc3113c8bd3f6e`. Actual EntryView uses startDate/endDate, timezone, raceName, city, categoryLabel, state, editionStatus and sources. Synthetic fixtures only, no member data, no production links, no code or dependencies. This is a proposed deterministic serialization contract for the lead to compare against, not a claim about current runtime behavior or calendar client support.

## Conventions

Freeze clock at 2026-12-17T07:00:00Z except CAL-07. Browser timezone does not shift all-day DATE values: compare eligibility using race-local today, calculate exclusive end by calendar-day arithmetic (the fixture generator used UTC noon solely for date-only Gregorian arithmetic; runtime must not reinterpret local midnight as a timed event). Treat known date today as eligible pending lead/owner confirmation; past start is ineligible, including already-started multi-day events unless owner separately approves a different rule. Require authorized own, published, upcoming Planning/Registered, valid Gregorian date/range and trustworthy timezone. Invalid or inaccessible rows return no export; never leak unauthorized entry existence. No invented times, timezone offsets or VTIMEZONE for DATE values.

Exact golden bytes below use UTF-8 (no BOM), CRLF after EVERY displayed physical line including END:VCALENDAR; Markdown fences display line breaks, not actual wire CRLF. Fold at maximum 75 UTF-8 octets per physical line, continuation begins with one ASCII space (counts toward 75); unfold by removing CRLF + one space. Escape backslash, semicolon, comma, newline in TEXT values. Fixed synthetic DTSTAMP 20261217T070000Z for serialization tests (independent fixed clock for CAL-07 payload), opaque fixture UID shared across reminder choices, not account/member/internal ID; production UID algorithm lead-owned. Google URL uses URLSearchParams form encoding with parameter order action,text,dates,location,details; text = race + category, details = official-check note and optional reviewed official link; no target, IG, identity or internal route. Exact expected URL string uses this agreed test order; client verification separate. Google reminders are set in Google Calendar; no alarm URL parameter. ICS None omits VALARM, 1 day = -P1D, 1 week = -P7D. No "Saved" confirmation, OAuth, synchronization or guarantee.

## Eligible cases

| ID | Case | Date(s) inclusive | Race timezone | State | Result / exclusive DTEND | Alarm |
| --- | --- | --- | --- | --- | --- | --- |
| CAL-01 | Single-day | 2027-01-16 / (same day) | Asia/Jakarta | registered | ELIGIBLE / 2027-01-17 | -P1D |
| CAL-02 | Multi-day | 2027-05-07 / 2027-05-09 | Asia/Jakarta | planning | ELIGIBLE / 2027-05-10 | None |
| CAL-03 | Month boundary | 2027-01-31 / 2027-02-01 | Asia/Jakarta | planning | ELIGIBLE / 2027-02-02 | -P7D |
| CAL-04 | Year boundary | 2027-12-31 / 2028-01-01 | Asia/Jakarta | registered | ELIGIBLE / 2028-01-02 | -P1D |
| CAL-05 | Leap boundary | 2028-02-28 / 2028-02-29 | Asia/Jakarta | planning | ELIGIBLE / 2028-03-01 | None |
| CAL-06 | Timezone mismatch and UTF-8 escaping/folding | 2027-06-06 / 2027-06-06 | Pacific/Auckland | registered | ELIGIBLE / 2027-06-07 | -P7D |
| CAL-07 | Race-local today (timezone boundary) | 2027-01-02 / (same day) | Pacific/Apia | planning | ELIGIBLE / 2027-01-03 | None |

## Exact eligible payloads

### CAL-01 - Single-day

Own published upcoming registered entry; null end defaults to start. Evaluation time: 2026-12-17T07:00:00Z. Own entry, published. Summary: `Forest Loop 15K`. No reviewed source included.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=Forest+Loop+15K&dates=20270116%2F20270117&location=Bogor&details=Check+official+race+details+before+race+day.
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-01@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270116
DTEND;VALUE=DATE:20270117
SUMMARY:Forest Loop 15K
LOCATION:Bogor
DESCRIPTION:Check official race details before race day.
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P1D
DESCRIPTION:Race reminder
END:VALARM
END:VEVENT
END:VCALENDAR
```

### CAL-02 - Multi-day

Inclusive final day 9 May; exclusive end 10 May. Evaluation time: 2026-12-17T07:00:00Z. Own entry, published. Summary: `Valley Miles 50K`. No reviewed source included.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=Valley+Miles+50K&dates=20270507%2F20270510&location=Banyuwangi&details=Check+official+race+details+before+race+day.
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-02@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270507
DTEND;VALUE=DATE:20270510
SUMMARY:Valley Miles 50K
LOCATION:Banyuwangi
DESCRIPTION:Check official race details before race day.
END:VEVENT
END:VCALENDAR
```

### CAL-03 - Month boundary

Exclusive end crosses into February. Evaluation time: 2026-12-17T07:00:00Z. Own entry, published. Summary: `River Run 10K`. No reviewed source included.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=River+Run+10K&dates=20270131%2F20270202&location=Surakarta&details=Check+official+race+details+before+race+day.
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-03@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270131
DTEND;VALUE=DATE:20270202
SUMMARY:River Run 10K
LOCATION:Surakarta
DESCRIPTION:Check official race details before race day.
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P7D
DESCRIPTION:Race reminder
END:VALARM
END:VEVENT
END:VCALENDAR
```

### CAL-04 - Year boundary

Exclusive end uses 2028, not 2027. Evaluation time: 2026-12-17T07:00:00Z. Own entry, published. Summary: `New Year Trail 20K`. No reviewed source included.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=New+Year+Trail+20K&dates=20271231%2F20280102&location=Bandung&details=Check+official+race+details+before+race+day.
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-04@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20271231
DTEND;VALUE=DATE:20280102
SUMMARY:New Year Trail 20K
LOCATION:Bandung
DESCRIPTION:Check official race details before race day.
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P1D
DESCRIPTION:Race reminder
END:VALARM
END:VEVENT
END:VCALENDAR
```

### CAL-05 - Leap boundary

Valid leap day; exclusive end 1 March. Evaluation time: 2026-12-17T07:00:00Z. Own entry, published. Summary: `Leap Loop 5K`. No reviewed source included.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=Leap+Loop+5K&dates=20280228%2F20280301&location=Malang&details=Check+official+race+details+before+race+day.
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-05@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20280228
DTEND;VALUE=DATE:20280301
SUMMARY:Leap Loop 5K
LOCATION:Malang
DESCRIPTION:Check official race details before race day.
END:VEVENT
END:VCALENDAR
```

### CAL-06 - Timezone mismatch and UTF-8 escaping/folding

Browser America/Los_Angeles or Asia/Jakarta; preserve race-local 6 June. Synthetic UTF-8 city and reserved text characters test escaping. Evaluation time: 2026-12-17T07:00:00Z. Own entry, published. Summary: `Dawn, Hills; Loop 30K`. Reviewed source: https://race.example.test/info?a=1&b=2.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=Dawn%2C+Hills%3B+Loop+30K&dates=20270606%2F20270607&location=Kota+Uji%2C+Caf%C3%A9+%C3%89lan%3B+Jalur%5CUtara%0AS%C3%A3o+Bento+%E2%80%93+%C3%89l%C3%A9vation+%E2%80%93+Kota+Uji+%C3%89%C3%89%C3%89&details=Check+official+race+details+before+race+day.%0Ahttps%3A%2F%2Frace.example.test%2Finfo%3Fa%3D1%26b%3D2
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-06@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270606
DTEND;VALUE=DATE:20270607
SUMMARY:Dawn\, Hills\; Loop 30K
LOCATION:Kota Uji\, Café Élan\; Jalur\\Utara\nSão Bento – Élévation 
 – Kota Uji ÉÉÉ
DESCRIPTION:Check official race details before race day.\nhttps://race.exam
 ple.test/info?a=1&b=2
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P7D
DESCRIPTION:Race reminder
END:VALARM
END:VEVENT
END:VCALENDAR
```

LOCATION physical-line UTF-8 octet counts: 75, 20; continuation space included. Escaped comma, semicolon, backslash and newline survive unfolding. No multibyte code point split. The city string is a synthetic adversarial input, not an actual place.

### CAL-07 - Race-local today (timezone boundary)

Race-local 2 Jan, browser Los Angeles still 1 Jan. Own valid race on its local date is eligible under proposed today-inclusive interpretation; lead/owner confirms. Evaluation time: 2027-01-01T11:30:00Z. Own entry, published. Summary: `Daylight Run 5K`. No reviewed source included.

Google URL (exact):

```text
https://calendar.google.com/calendar/render?action=TEMPLATE&text=Daylight+Run+5K&dates=20270102%2F20270103&location=Apia&details=Check+official+race+details+before+race+day.
```

ICS (exact physical lines; CRLF including final line):

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-07@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270102
DTEND;VALUE=DATE:20270103
SUMMARY:Daylight Run 5K
LOCATION:Apia
DESCRIPTION:Check official race details before race day.
END:VEVENT
END:VCALENDAR
```

## Reminder variants for CAL-01 (same URL, same UID, same dates)

The default -P1D is above; full alternative .ics payloads below. Changing reminder never changes Google draft URL or UID.

### None

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-01@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270116
DTEND;VALUE=DATE:20270117
SUMMARY:Forest Loop 15K
LOCATION:Bogor
DESCRIPTION:Check official race details before race day.
END:VEVENT
END:VCALENDAR
```

### -P7D

```ics
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//USS Running//EN
BEGIN:VEVENT
UID:fixture-01@ussrunning.com
DTSTAMP:20261217T070000Z
DTSTART;VALUE=DATE:20270116
DTEND;VALUE=DATE:20270117
SUMMARY:Forest Loop 15K
LOCATION:Bogor
DESCRIPTION:Check official race details before race day.
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-P7D
DESCRIPTION:Race reminder
END:VALARM
END:VEVENT
END:VCALENDAR
```

## Ineligible cases - no URL and no ICS

Use same synthetic reference clock, valid Asia/Jakarta timezone unless stated, same generic synthetic race/category, and no private data. Every row has exact expected Google URL = NONE, exact .ics = NONE (zero generated bytes, no file, no popup), with visible reason only for authorized known entry. An unauthorized response must not reveal why an otherwise private entry is ineligible.

| ID | Case | Start | End | Edition | Entry | Ownership/availability | Eligibility and reason | Google URL | ICS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CAL-08 | TBC / missing date | null | null | published | planning | own | Date unknown; calendar export unavailable. | NONE | NONE |
| CAL-09 | Postponed | 2027-05-01 | null | postponed | registered | own | Postponed even if old date remains. | NONE | NONE |
| CAL-10 | Cancelled | 2027-05-01 | null | cancelled | planning | own | Cancelled. | NONE | NONE |
| CAL-11 | Withdrawn | 2027-05-01 | null | published | withdrawn | own | Withdrawn. | NONE | NONE |
| CAL-12 | Past | 2026-12-16 | null | published | registered | own | Race-local date before 17 Dec 2026. | NONE | NONE |
| CAL-13 | Other member | 2027-05-01 | null | published | registered | other | Deny without exposing existence/details. | NONE | NONE |
| CAL-14 | Invalid non-leap date | 2027-02-29 | null | published | planning | own | Reject impossible date, do not normalize. | NONE | NONE |
| CAL-15 | Invalid end before start | 2027-06-10 | 2027-06-09 | published | planning | own | Reject range. | NONE | NONE |
| CAL-16 | Unavailable or unauthenticated | 2027-05-01 | null | published | planning | unavailable | No trusted own-entry data; no export. | NONE | NONE |
| CAL-17 | Unpublished | 2027-05-01 | null | draft | planning | own | Not published. | NONE | NONE |
| CAL-18 | Unknown timezone | 2027-05-01 | null | published | planning | own | Invalid/unavailable race timezone: fail closed if local eligibility cannot be determined. | NONE | NONE |

## Acceptance evidence

Check valid same-day null end, explicit same-day end, inclusive last day, leap/non-leap validation, end-before-start, unknown date/timezone, race-local today vs browser, ownership and publication/entry state. Google decode must equal fixture fields, no private fields; .ics bytes must use CRLF, UTF-8 and reversible 75-octet folds. Test optional source omission, reviewed source inclusion and escaping; no external source fetch. Verify chosen reminder and exact VALUE=DATE, stable opaque UID, frozen UTC stamp. Verify actual Apple Calendar/iOS Safari, Android Google Calendar and macOS import separately. These are expected values, not executed application or physical-device results. No production access, new tests in repository, protected changes or merge.
