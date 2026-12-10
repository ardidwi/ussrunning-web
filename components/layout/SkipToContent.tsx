export const MAIN_CONTENT_ID = "main-content";

export function SkipToContent() {
  return <a className="uss-skip-link" href={`#${MAIN_CONTENT_ID}`}>Skip to content</a>;
}
