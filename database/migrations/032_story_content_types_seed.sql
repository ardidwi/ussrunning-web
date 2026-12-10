-- Seed the story content types (owner request 2026-12-10). uss.story_content_types (003) was never seeded by a
-- migration, so production had no type and Admin > Stories could not create a story ("Select a type" only).
-- Additive and idempotent: existing rows (including any renamed or deactivated by an operator) are left as they are.
-- The 'race-report' row is the 032 schema marker (lib/system-health/checks/platform.ts, kind story_type).
INSERT INTO uss.story_content_types(code,name,is_active) VALUES
 ('story','Story',true),
 ('news','News',true),
 ('race-report','Race Report',true),
 ('event-recap','Event Recap',true),
 ('announcement','Announcement',true)
ON CONFLICT (code) DO NOTHING;
