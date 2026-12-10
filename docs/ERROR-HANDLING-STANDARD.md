# Application error handling

Use the most specific message the application can support. Preserve the user's input where it is safe to do so. Put keyboard focus on a full-page error heading and use a persistent status region for connectivity announcements.

| Situation | User copy | Recovery |
| --- | --- | --- |
| Connection lost | “You're offline. Some features may be unavailable.” | Announce “Connection restored.” when the browser reports it. The signal says nothing about service health or whether a request succeeded. |
| Service failure | “Something isn't working on our side. Please try again shortly.” | Offer Try again for page reads, and links to Home and MY USS. Show a short support reference. |
| Slow response | “This is taking longer than usual.” | Keep the progress state visible and prevent duplicate submission. A timeout does not establish a mutation's outcome. |
| Uncertain result | “We couldn't confirm whether this went through. Check the latest status before trying again.” | Reconcile against the server before enabling retry. Keep the unresolved state visible if the server cannot be reached. |
| Session expired | “Your session expired. Sign in again to continue.” | Use this only when expiry is established. Offer sign-in and return to the intended page if permitted. |
| Maintenance | “USS is temporarily unavailable for maintenance. Please check back shortly.” | Use this only for confirmed maintenance. Share a return time only when one is known. |
| Stale page files | “A new version of USS is available.” | Offer Reload. The action refreshes the current page only when the user chooses it. |

## Uncertain writes

Reconcile an unknown mutation outcome before retry. A dropped connection or a timeout can happen after the server commits. Read the authoritative status or check the existing operation identifier. If the write succeeded, show the stored result. If the server confirms it did not take effect, allow an explicit retry using the same idempotency key where the operation supports one. Keep retry unavailable while the outcome is unknown. Reconnect, page recovery, and reload must never replay a mutation automatically.

## Boundaries and support

Use Next.js route and global boundaries for unexpected render failures. Keep framework routing signals such as `redirect()` and `notFound()` in Next.js control flow. Handle expected outcomes in the feature with typed results and targeted feedback.

A numeric Next.js digest can be matched to server logs. A reference beginning with `C-` identifies the client occurrence in the browser console. Share only the support reference with the user. Keep stack traces, exception messages, request payloads and personal data out of the fallback. Connectivity notices rely on browser events. Chunk-load errors may also occur during a temporary asset delivery failure, so recovery uses an explicit reload.
