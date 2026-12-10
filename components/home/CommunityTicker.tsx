"use client";

import { useId, useState, useSyncExternalStore } from "react";

const motionPreference = "(prefers-reduced-motion: no-preference)";

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia(motionPreference);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function CommunityTicker({ message }: { message: string }) {
  const trackId = useId();
  const motion = useSyncExternalStore(subscribeToMotion, () => window.matchMedia(motionPreference).matches, () => false);
  const [paused, setPaused] = useState(false);
  const action = paused ? "Play" : "Pause";

  return (
    <section className="ticker" aria-label="Community message" data-motion={motion || undefined}>
      <p className="ticker-message">{message}</p>
      {motion && (
        <>
          <div id={trackId} className="ticker-track" aria-hidden="true">
            <div className="ticker-marquee" data-paused={paused}>
              {[0, 1].map((group) => (
                <div className="ticker-group" key={group}>
                  {Array.from({ length: 6 }, (_, index) => <span key={index}>{message}</span>)}
                </div>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="ticker-toggle"
            aria-label={`${action} community ticker`}
            aria-controls={trackId}
            onClick={() => setPaused((current) => !current)}
          >
            {action}
          </button>
        </>
      )}
    </section>
  );
}
