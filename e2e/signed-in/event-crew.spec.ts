import { expect, test, type APIRequestContext } from "@playwright/test";
import { signIn } from "./session";

async function sql(request: APIRequestContext, query: string, params: unknown[] = []) {
  const response = await request.post("http://127.0.0.1:3141/sql", { data: { query, params } });
  expect(response.ok()).toBeTruthy();
  const body = await response.json() as { rows: string[][] };
  return body.rows;
}

test("Event Crew can look up and confirm attendance only for an assigned run", async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const [[crewId, version]] = await sql(request, "SELECT id,version::text FROM uss.accounts WHERE auth_provider_user_id=$1", ["e2e-provider-journey"]);
  const [[rootId]] = await sql(request, "SELECT id FROM uss.accounts WHERE auth_provider_user_id=$1", ["e2e-provider-super"]);
  const [[runnerId, memberNumber]] = await sql(request, "SELECT id,member_number::text FROM uss.accounts WHERE auth_provider_user_id=$1", ["e2e-provider-waitlister"]);
  const [[eventId]] = await sql(request, `
    INSERT INTO uss.events(slug,title,starts_at,ends_at,status,visibility,checkin_enabled,checkin_opens_at,checkin_closes_at)
    VALUES('e2e-crew-run','Synthetic Crew Run',now()+interval '12 days',now()+interval '13 days',
      'registration_open','public',true,now()-interval '1 hour',now()+interval '1 hour') RETURNING id`);
  const [[otherRun]] = await sql(request, "SELECT id FROM uss.events WHERE title=$1", ["Saturday Long Run: Senayan Loop"]);
  await sql(request, "INSERT INTO uss.event_registrations(event_id,account_id,status) VALUES($1,$2,'confirmed')", [eventId,runnerId]);

  const crewContext = await browser.newContext({ viewport: { width:390, height:844 } });
  const rootContext = await browser.newContext();
  try {
    await signIn(crewContext,"journey");
    await signIn(rootContext,"super_admin");
    const crew = await crewContext.newPage();
    const root = await rootContext.newPage();
    await crew.goto("/admin?module=check-in");
    await expect(crew.getByRole("button",{ name:"Find participant" })).toHaveCount(0);

    expect(await sql(request,"SELECT code FROM uss.manage_role($1,$2,'grant','event_crew',$3,'Synthetic crew browser check')",
      [rootId,crewId,Number(version)])).toEqual([["OK"]]);
    await crew.goto("/admin");
    await expect(crew).toHaveURL(/module=check-in/);
    await expect(crew.getByText("No assigned runs")).toBeVisible();
    await crew.screenshot({ path:info.outputPath("unassigned-crew-390.png") });

    await root.goto(`/admin?module=roles&crew=${crewId}&event=${eventId}`);
    await root.waitForLoadState("networkidle");
    const future = new Date(Date.now()+3600000);
    const browserLocal = await root.evaluate(iso => {
      const date = new Date(iso);
      return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
    },future.toISOString());
    await root.getByLabel("Access expires (your local time)").fill(browserLocal);
    await root.getByLabel("Reason for access").fill("Synthetic staffed assignment");
    await expect(root.getByLabel("Access expires (your local time)")).toHaveValue(browserLocal);
    await root.getByRole("button",{ name:"Assign to run" }).click();
    await expect(root.getByRole("button",{ name:"Revoke run access" })).toBeVisible();

    await crew.goto(`/admin?module=check-in&event=${otherRun}`);
    await expect(crew.getByText("Run unavailable")).toBeVisible();
    await crew.goto("/admin?module=check-in");
    await expect(crew.getByRole("heading",{ name:"Synthetic Crew Run" })).toBeVisible();
    await expect(crew.getByText("Saturday Long Run: Senayan Loop")).toHaveCount(0);
    await crew.getByRole("link",{ name:"Open run" }).click();
    await crew.waitForLoadState("networkidle");
    await crew.getByLabel("USS ID",{ exact:true }).fill("USS-"+memberNumber.padStart(6,"0"));
    await crew.getByRole("button",{ name:"Find participant" }).click();
    await expect(crew.getByRole("button",{ name:"Confirm check-in" })).toBeVisible();
    expect(await sql(request,"SELECT count(*)::text FROM uss.check_ins WHERE event_id=$1",[eventId])).toEqual([["0"]]);
    await crew.screenshot({ path:info.outputPath("assigned-confirmation-390.png") });
    await crew.getByRole("button",{ name:"Confirm check-in" }).click();
    await expect(crew.getByText("Checked in", { exact:false }).first()).toBeVisible();
    expect(await sql(request,"SELECT crew_credential FROM uss.check_ins WHERE event_id=$1",[eventId])).toEqual([["uss_id"]]);
    await crew.setViewportSize({ width:1280, height:900 });
    await crew.screenshot({ path:info.outputPath("assigned-attendance-1280.png") });

    await root.getByLabel("Reason for revocation").fill("Synthetic assignment ended");
    await root.getByRole("button",{ name:"Revoke run access" }).click();
    await expect(root.getByText("Assignment revoked.")).toBeVisible();
    await crew.goto(`/admin?module=check-in&event=${eventId}`);
    await expect(crew.getByText("Run unavailable")).toBeVisible();
  } finally {
    await crewContext.close();
    await rootContext.close();
    await sql(request,`DELETE FROM uss.account_roles WHERE account_id=$1 AND
      role_id=(SELECT id FROM uss.roles WHERE code='event_crew')`,[crewId]);
  }
});
