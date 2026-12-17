// Synthetic race catalog and entries for the signed-in harness (039). Fictional races, fictional runners, example.test
// links only. Loaded only when USS_E2E_RACES=1 (screenshots / race e2e); it also turns both race switches ON through
// the super-admin function, inside this throwaway PGlite database only. Dates are relative to today (Asia/Jakarta).
export async function seedRaces(query, ids) {
  const day = (offset) => `((now() AT TIME ZONE 'Asia/Jakarta')::date + ${Number(offset)})`;
  const edition = async (name, label, offset, city, status = "published") => {
    const [s] = await query("INSERT INTO uss.race_series(canonical_name,normalized_name,created_by) VALUES($1,lower($1),$2) RETURNING id", [name, ids.super_admin]);
    const [e] = await query(`INSERT INTO uss.race_editions(series_id,edition_label,local_start_date,city,status,created_by)
      VALUES($1,$2,${offset === null ? "NULL" : day(offset)},$3,$4,$5) RETURNING id`, [s.id, label, city, status, ids.super_admin]);
    return e.id;
  };
  const category = async (ed, label, discipline, metres) =>
    (await query("INSERT INTO uss.race_categories(edition_id,category_label,discipline,distance_m) VALUES($1,$2,$3,$4) RETURNING id", [ed, label, discipline, metres]))[0].id;
  const source = (ed, kind, url, review = "verified") =>
    query(`INSERT INTO uss.race_sources(edition_id,kind,original_url,normalized_url,review_state,submitted_by,reviewed_by,reviewed_at)
      VALUES($1,$2,$3,$3,$4,$5,CASE WHEN $4='unreviewed' THEN NULL ELSE $5::uuid END,CASE WHEN $4='unreviewed' THEN NULL ELSE now() END)`, [ed, kind, url, review, ids.super_admin]);
  const entry = (account, ed, cat, state, targetSeconds = null, support = false) =>
    query(`INSERT INTO uss.race_entries(account_id,edition_id,category_id,state,target_kind,target_seconds,support_interest,withdrawn_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $4='withdrawn' THEN now() END)`, [account, ed, cat, state, targetSeconds ? "duration" : "finish_only", targetSeconds, support]);
  const runners = [];
  for (let i = 0; i < 9; i++) {
    const [a] = await query("INSERT INTO uss.accounts(auth_provider_user_id,email,display_name,status,email_verified_at) VALUES($1,$2,$3,'active',now()) RETURNING id",
      [`e2e-racer-${i}`, `racer-${i}@e2e.example.test`, `Pelari Contoh ${i + 1}`]);
    await query("INSERT INTO uss.member_profiles(account_id,full_name,instagram_handle) VALUES($1,$2,$3)", [a.id, `Pelari Contoh ${i + 1}`, `pelari.contoh${i + 1}`]);
    runners.push(a.id);
  }
  await query("UPDATE uss.member_profiles SET instagram_handle='rani.lari.contoh' WHERE account_id=$1", [ids.member]);

  const city = await edition("Kota Contoh Marathon", "2027", 20, "Jakarta");
  const cityFull = await category(city, "Marathon", "road", 42195), cityHalf = await category(city, "Half Marathon", "road", 21097.5), city10 = await category(city, "10K", "road", 10000);
  await source(city, "website", "https://kota-contoh-marathon.example.test/");
  await source(city, "instagram", "https://www.instagram.com/kotacontohmarathon/", "unreviewed");
  const trail = await edition("Gunung Contoh Trail", "2027", 25, "Malang");
  const trail30 = await category(trail, "30K", "trail", 30000), trail15 = await category(trail, "15K", "trail", 15000);
  await source(trail, "website", "https://gunung-contoh-trail.example.test/");
  const night = await edition("Lari Malam Contoh", "2027", 40, "Bandung");
  const night10 = await category(night, "10K", "road", 10000), night5 = await category(night, "5K", "road", 5000);
  await source(night, "instagram", "https://www.instagram.com/larimalamcontoh/");
  const past = await edition("Pantai Contoh 21K", "2026", -60, "Bali");
  const past21 = await category(past, "21K", "road", 21097.5);
  const draft = await edition("Danau Contoh Ultra", "2027", null, "Toba", "draft");
  await category(draft, "50K", "trail", 50000);

  // Member persona: next race registered with a target, two more upcoming, one finished, one withdrawn.
  await entry(ids.member, city, cityHalf, "registered", 2 * 3600 + 5 * 60, true);
  await entry(ids.member, trail, trail15, "planning");
  await entry(ids.member, night, night10, "planning", 52 * 60);
  await entry(ids.member, past, past21, "registered", 2 * 3600 + 15 * 60);
  // Cohorts: city race 9 + member = 10 (Popular), trail 5 + member = 6 (Popular), night 2 + member = 3 (hidden).
  for (const [i, r] of runners.entries()) await entry(r, city, [cityFull, cityHalf, city10][i % 3], i < 6 ? "registered" : "planning", i % 2 ? null : 3600 + i * 600, i % 4 === 0);
  for (const r of runners.slice(0, 5)) await entry(r, trail, r === runners[0] ? trail30 : trail15, "registered");
  for (const r of runners.slice(5, 7)) await entry(r, night, night5, "planning");

  // Review queue: one member proposal with an unreviewed link.
  const [p] = await query(`INSERT INTO uss.race_proposals(submitted_by,race_name,normalized_name,local_start_date,city,category_label,discipline,distance_m,entry_state,target_kind)
    VALUES($1,'Sungai Contoh Fun Run','sungai contoh fun run',${day(50)},'Surabaya','10K','road',10000,'planning','finish_only') RETURNING id`, [runners[8]]);
  await query("INSERT INTO uss.race_sources(proposal_id,kind,original_url,normalized_url,submitted_by) VALUES($1,'website',$2,$2,$3)",
    [p.id, "https://sungai-contoh.example.test/", runners[8]]);

  for (const feature of ["race_journey", "race_hub"]) {
    const [r] = await query("SELECT uss.set_race_feature($1,$2,true,1,'Synthetic e2e harness only') AS r", [ids.super_admin, feature]);
    if (r.r?.code !== "OK") throw new Error("race harness switch: " + JSON.stringify(r.r));
  }
  return { city, trail, night, past, draft, proposal: p.id };
}
