import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Source regression only. Browser acceptance must exercise a signed-in
// member and a signed-out visitor through both desktop and mobile navigation.
test("public MY USS links share the protected dashboard destination", () => {
  const header = readFileSync("components/SiteHeader.tsx", "utf8");
  assert.match(header, /const accountHref = "\/dashboard";/);
  assert.match(header, /<LinkButton\s+href=\{accountHref\}\s+variant="navigation"/);
  assert.match(header, /\["MY USS", accountHref\]/);
});
