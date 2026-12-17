-- 040: account erasure covers the Race Journey tables from 039 (owner D09 follow-up, 2026-12-17).
-- 1. race_target_revisions stays append-only for everyone, except that uss.execute_account_deletion may delete the
--    revisions of the account it is erasing (same transaction-local flag the notification guard uses in 026).
--    The app role has no DELETE on any race table, so it cannot use the flag.
-- 2. uss.execute_account_deletion: unchanged from 026 except step 5 (race data) and the summary/audit fields.
--    Signature, SECURITY DEFINER, search_path and grants are unchanged.

CREATE FUNCTION uss.guard_race_target_revision_mutation() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, uss AS $$
BEGIN
  IF TG_OP = 'DELETE' AND COALESCE(current_setting('uss.erasure_account', true), '') <> ''
     AND EXISTS (SELECT 1 FROM uss.race_entries e WHERE e.id = OLD.entry_id
       AND e.account_id::text = current_setting('uss.erasure_account', true)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'History is append-only' USING ERRCODE = '23514';
END;
$$;
REVOKE ALL ON FUNCTION uss.guard_race_target_revision_mutation() FROM PUBLIC;
DROP TRIGGER race_target_revisions_append_only ON uss.race_target_revisions;
CREATE TRIGGER race_target_revisions_append_only BEFORE UPDATE OR DELETE ON uss.race_target_revisions
  FOR EACH ROW EXECUTE FUNCTION uss.guard_race_target_revision_mutation();

CREATE OR REPLACE FUNCTION uss.execute_account_deletion(actor uuid, p_request uuid, p_version integer)
RETURNS TABLE(out_code text, out_data jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, uss AS $$
DECLARE
  v_request uss.data_deletion_requests; v_target uss.accounts;
  v_roles integer; v_passes integer; v_registrations integer; v_answers integer; v_notes integer;
  v_notifications integer; v_tokens integer; v_profiles integer; v_avatars integer; v_summary jsonb;
  v_race_entries integer; v_race_targets integer; v_race_proposals integer; v_race_links integer; v_race_prefs integer;
BEGIN
  IF actor IS NULL OR p_request IS NULL OR p_version IS NULL OR p_version < 1 THEN
    RETURN QUERY SELECT 'DATA_RIGHTS_INVALID_INPUT'::text, NULL::jsonb; RETURN;
  END IF;
  SELECT * INTO v_request FROM uss.data_deletion_requests WHERE id = p_request;
  IF v_request.id IS NULL THEN
    IF NOT uss.data_rights_authorized(actor, ARRAY['super_admin']) THEN
      RETURN QUERY SELECT 'DATA_RIGHTS_FORBIDDEN'::text, NULL::jsonb; RETURN;
    END IF;
    RETURN QUERY SELECT 'DATA_RIGHTS_NOT_FOUND'::text, NULL::jsonb; RETURN;
  END IF;
  PERFORM id FROM uss.accounts WHERE id IN (actor, v_request.account_id) ORDER BY id FOR UPDATE;
  PERFORM r.id FROM uss.roles r WHERE r.code = 'super_admin' FOR UPDATE;
  IF NOT uss.data_rights_authorized(actor, ARRAY['super_admin']) THEN
    RETURN QUERY SELECT 'DATA_RIGHTS_FORBIDDEN'::text, NULL::jsonb; RETURN;
  END IF;
  SELECT * INTO v_request FROM uss.data_deletion_requests WHERE id = p_request FOR UPDATE;
  IF v_request.account_id = actor THEN
    RETURN QUERY SELECT 'DATA_RIGHTS_SELF_ACTION_FORBIDDEN'::text, NULL::jsonb; RETURN;
  END IF;
  SELECT * INTO v_target FROM uss.accounts WHERE id = v_request.account_id;
  IF v_request.status = 'executed' THEN
    RETURN QUERY SELECT 'OK'::text, jsonb_build_object('alreadyExecuted', true,
      'request', uss.data_deletion_request_json(v_request), 'providerUserId', v_target.auth_provider_user_id,
      'objects', COALESCE((SELECT jsonb_agg(jsonb_build_object('mediaId', o.media_id, 'storageProvider', m.storage_provider,
        'storageKey', m.storage_key) ORDER BY o.media_id) FROM uss.data_erasure_objects o
        JOIN uss.media_assets m ON m.id = o.media_id WHERE o.request_id = p_request AND o.status = 'pending'), '[]'::jsonb));
    RETURN;
  END IF;
  IF v_request.status <> 'approved' THEN
    RETURN QUERY SELECT 'DATA_RIGHTS_INVALID_TRANSITION'::text, NULL::jsonb; RETURN;
  END IF;
  IF v_request.version <> p_version THEN RETURN QUERY SELECT 'DATA_RIGHTS_CONFLICT'::text, NULL::jsonb; RETURN; END IF;
  IF uss.data_rights_has_role(v_target.id, 'super_admin') AND uss.data_rights_usable_super_admins() <= 1 THEN
    RETURN QUERY SELECT 'DATA_RIGHTS_LAST_SUPER_ADMIN'::text, NULL::jsonb; RETURN;
  END IF;

  -- 1. Account: deactivate first so triggers revoke passes and suppress new notifications.
  SELECT count(*)::integer INTO v_passes FROM uss.event_passes p JOIN uss.event_registrations r ON r.id = p.registration_id
    WHERE r.account_id = v_target.id AND p.status = 'active';
  UPDATE uss.accounts SET status = 'deactivated', email = ('deleted-' || id::text || '@erased.invalid')::public.citext,
    display_name = NULL, last_login_at = NULL, email_verified_at = NULL WHERE id = v_target.id;
  DELETE FROM uss.account_roles WHERE account_id = v_target.id;
  GET DIAGNOSTICS v_roles = ROW_COUNT;
  UPDATE uss.email_verification_tokens SET invalidated_at = clock_timestamp()
    WHERE account_id = v_target.id AND consumed_at IS NULL AND invalidated_at IS NULL;
  GET DIAGNOSTICS v_tokens = ROW_COUNT;

  -- 2. Profile and avatar: rows erased, avatar assets archived and queued for physical delete.
  INSERT INTO uss.data_erasure_objects(request_id, media_id)
    SELECT p_request, m.id FROM uss.media_assets m WHERE m.uploaded_by = v_target.id AND m.purpose = 'member_avatar'
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_avatars = ROW_COUNT;
  DELETE FROM uss.member_profiles WHERE account_id = v_target.id;
  GET DIAGNOSTICS v_profiles = ROW_COUNT;
  UPDATE uss.media_assets SET status = 'archived', archived_at = COALESCE(archived_at, clock_timestamp()),
    alt_text = NULL, caption = NULL, original_filename = NULL
    WHERE uploaded_by = v_target.id AND purpose = 'member_avatar';

  -- 3. Event participation: rows retained for anonymised counts; free text and answers erased;
  --    upcoming registrations release their place.
  UPDATE uss.event_registrations r SET status = 'cancelled', cancelled_at = clock_timestamp()
    FROM uss.events e WHERE e.id = r.event_id AND r.account_id = v_target.id
      AND r.status IN ('pending','confirmed','waitlisted') AND e.starts_at > clock_timestamp();
  GET DIAGNOSTICS v_registrations = ROW_COUNT;
  UPDATE uss.event_registrations SET admin_note = NULL WHERE account_id = v_target.id AND admin_note IS NOT NULL;
  GET DIAGNOSTICS v_notes = ROW_COUNT;
  DELETE FROM uss.registration_field_values v USING uss.event_registrations r
    WHERE r.id = v.registration_id AND r.event_id = v.event_id AND r.account_id = v_target.id;
  GET DIAGNOSTICS v_answers = ROW_COUNT;

  -- 4. Notification history: delivery facts retained, recipient and rendered payload redacted.
  PERFORM set_config('uss.erasure_account', v_target.id::text, true);
  UPDATE uss.notification_deliveries SET recipient = 'erased@erased.invalid',
    payload = CASE WHEN payload IS NULL THEN NULL ELSE '{"erased": true}'::jsonb END,
    last_error_summary = NULL,
    cancelled_at = CASE WHEN cancelled_at IS NULL AND status IN ('queued','failed') THEN clock_timestamp() ELSE cancelled_at END,
    retryable = false, next_attempt_at = NULL
    WHERE account_id = v_target.id;
  GET DIAGNOSTICS v_notifications = ROW_COUNT;
  PERFORM set_config('uss.erasure_account', '', true);

  -- 5. Race Journey (039): the member's own entries, target history, proposals (with their links) and the
  --    "no Instagram account" choice are erased. Catalog races stay; links the member suggested to the catalog stay
  --    as catalog facts without the link to the member. The Instagram handle went with the profile in step 2.
  PERFORM set_config('uss.erasure_account', v_target.id::text, true);
  DELETE FROM uss.race_target_revisions t USING uss.race_entries e WHERE e.id = t.entry_id AND e.account_id = v_target.id;
  GET DIAGNOSTICS v_race_targets = ROW_COUNT;
  PERFORM set_config('uss.erasure_account', '', true);
  DELETE FROM uss.race_entries WHERE account_id = v_target.id;
  GET DIAGNOSTICS v_race_entries = ROW_COUNT;
  DELETE FROM uss.race_sources s USING uss.race_proposals p WHERE p.id = s.proposal_id AND p.submitted_by = v_target.id;
  DELETE FROM uss.race_proposals WHERE submitted_by = v_target.id;
  GET DIAGNOSTICS v_race_proposals = ROW_COUNT;
  UPDATE uss.race_sources SET submitted_by = NULL WHERE submitted_by = v_target.id;
  GET DIAGNOSTICS v_race_links = ROW_COUNT;
  DELETE FROM uss.member_race_preferences WHERE account_id = v_target.id;
  GET DIAGNOSTICS v_race_prefs = ROW_COUNT;

  v_summary := jsonb_build_object('rolesRemoved', v_roles, 'passesRevoked', v_passes,
    'verificationTokensInvalidated', v_tokens, 'profilesErased', v_profiles, 'avatarObjectsQueued', v_avatars,
    'registrationsCancelled', v_registrations, 'registrationNotesErased', v_notes,
    'registrationAnswersErased', v_answers, 'notificationsRedacted', v_notifications,
    'raceEntriesErased', v_race_entries, 'raceTargetRevisionsErased', v_race_targets, 'raceProposalsErased', v_race_proposals,
    'raceLinksUnlinked', v_race_links, 'racePreferencesErased', v_race_prefs);
  UPDATE uss.data_deletion_requests SET status = 'executed', executed_by = actor, executed_at = clock_timestamp(),
    reason = NULL, erasure_summary = v_summary WHERE id = p_request RETURNING * INTO v_request;
  INSERT INTO uss.audit_logs(actor_account_id, action, entity_type, entity_id, change_summary)
    VALUES (actor, 'data_rights.deletion.executed', 'data_deletion_request', v_request.id,
      jsonb_build_object('fromStatus', 'approved', 'toStatus', 'executed', 'subjectAccountId', v_target.id,
        'version', v_request.version, 'summary', v_summary)),
      (actor, 'account.erased', 'account', v_target.id,
      jsonb_build_object('changedFields', ARRAY['status','email','display_name','roles','profile','races'],
        'requestId', v_request.id, 'toStatus', 'deactivated'));
  RETURN QUERY SELECT 'OK'::text, jsonb_build_object('alreadyExecuted', false,
    'request', uss.data_deletion_request_json(v_request), 'providerUserId', v_target.auth_provider_user_id,
    'objects', COALESCE((SELECT jsonb_agg(jsonb_build_object('mediaId', o.media_id, 'storageProvider', m.storage_provider,
      'storageKey', m.storage_key) ORDER BY o.media_id) FROM uss.data_erasure_objects o
      JOIN uss.media_assets m ON m.id = o.media_id WHERE o.request_id = p_request AND o.status = 'pending'), '[]'::jsonb));
END;
$$;
