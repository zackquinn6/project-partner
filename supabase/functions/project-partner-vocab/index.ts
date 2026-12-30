import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { getRequiredSecret } from "../_shared/auth.ts";
import { rentalOrderRejection } from "./rentalOrder.ts";

/**
 * Shared vocabulary API for Toolio (server to server), plus rental order attribution.
 * Contract: docs/PROJECT_PARTNER_INTEGRATION.md.
 * Auth: x-toolio-sync-token must equal the TOOLIO_SYNC_TOKEN secret. Body: { action, ...input }.
 */

const SETTLE_WINDOW_MS = 5 * 60 * 1000;
const MAX_PAGE = 1000;

const jsonHeaders = { "Content-Type": "application/json" };

function respond(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function tokensMatch(received: string, expected: string): boolean {
  const a = new TextEncoder().encode(received);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Postgres error codes raised by the vocab_* functions, mapped to HTTP. */
function statusForDbError(code: string | undefined): number {
  if (code === "23505") return 409;
  if (code === "42501") return 403;
  return 400;
}

function requireString(input: Record<string, unknown>, field: string): string {
  const value = input[field];
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required`);
  return value.trim();
}

function optionalString(input: Record<string, unknown>, field: string): string | null {
  const value = input[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new Error(`${field} must be a string`);
  return value.trim() || null;
}

serve(async (req) => {
  if (req.method !== "POST") return respond(405, { error: "POST only" });

  const expectedToken = getRequiredSecret("TOOLIO_SYNC_TOKEN");
  const receivedToken = req.headers.get("x-toolio-sync-token");
  if (!receivedToken || !tokensMatch(receivedToken, expectedToken)) return respond(401, { error: "Invalid sync token" });

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return respond(400, { error: "Body must be JSON" });
  }

  const db = createClient(getRequiredSecret("SUPABASE_URL"), getRequiredSecret("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });

  try {
    switch (input.action) {
      case "snapshot": {
        const { data, error } = await db.rpc("vocab_snapshot");
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, data);
      }

      case "changes_since": {
        const afterSeq = input.after_seq;
        const limit = input.limit;
        if (typeof afterSeq !== "number" || !Number.isInteger(afterSeq) || afterSeq < 0) {
          return respond(400, { error: "after_seq must be a non-negative integer" });
        }
        if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) {
          return respond(400, { error: `limit must be an integer from 1 to ${MAX_PAGE}` });
        }
        const settledBefore = new Date(Date.now() - SETTLE_WINDOW_MS).toISOString();
        const { data, error } = await db
          .from("vocab_change_events")
          .select("seq, entity, public_key, change_kind, payload, created_at")
          .gt("seq", afterSeq)
          .lt("created_at", settledBefore)
          .order("seq", { ascending: true })
          .limit(limit);
        if (error) return respond(400, { error: error.message });
        return respond(200, { events: data });
      }

      case "request_removal": {
        const { data, error } = await db.rpc("vocab_request_removal", {
          p_key: requireString(input, "key"),
          p_reason: optionalString(input, "reason"),
          p_replacement_key: optionalString(input, "replacement_key"),
          p_app: "toolio",
          p_email: requireString(input, "requested_by_email"),
        });
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(201, data);
      }

      case "decide_removal": {
        const decision = requireString(input, "decision");
        if (decision !== "approve" && decision !== "reject") return respond(400, { error: "decision must be approve or reject" });
        const { data, error } = await db.rpc("vocab_decide_removal", {
          p_request_id: requireString(input, "request_id"),
          p_app: "toolio",
          p_decision: decision,
          p_email: requireString(input, "decided_by_email"),
        });
        if (error) return respond(error.code === "P0001" && decision === "approve" ? 409 : statusForDbError(error.code), { error: error.message });
        return respond(200, data);
      }

      case "cancel_removal": {
        const { data, error } = await db.rpc("vocab_cancel_removal", {
          p_request_id: requireString(input, "request_id"),
          p_app: "toolio",
          p_email: requireString(input, "requested_by_email"),
        });
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, data);
      }

      case "propose_term": {
        const entity = requireString(input, "entity");
        if (!["tool", "material", "project", "tool_variation", "material_variation"].includes(entity)) {
          return respond(400, { error: "entity must be tool, material, project, tool_variation, or material_variation" });
        }
        const itemKind = requireString(input, "toolio_item_kind");
        if (!["inventory_core", "project", "inventory_variant"].includes(itemKind)) {
          return respond(400, { error: "toolio_item_kind must be inventory_core, project, or inventory_variant" });
        }
        const parentKey = optionalString(input, "parent_key");
        if (itemKind === "inventory_variant" && !parentKey) {
          return respond(400, { error: "parent_key is required for inventory_variant" });
        }
        if (itemKind !== "inventory_variant" && parentKey) {
          return respond(400, { error: "parent_key is only valid for inventory_variant" });
        }
        const rpcArgs: Record<string, unknown> = {
          p_entity: entity,
          p_key: requireString(input, "key"),
          p_name: requireString(input, "name"),
          p_description: optionalString(input, "description"),
          p_item_kind: itemKind,
          p_item_id: requireString(input, "toolio_item_id"),
          p_requested_by: requireString(input, "requested_by"),
        };
        if (parentKey) rpcArgs.p_parent_key = parentKey;
        const { data, error } = await db.rpc("vocab_propose_term", rpcArgs);
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(201, data);
      }

      case "cancel_proposal": {
        const { data, error } = await db.rpc("vocab_cancel_proposal", {
          p_proposal_id: requireString(input, "proposal_id"),
          p_requested_by: requireString(input, "requested_by"),
        });
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, data);
      }

      // Shared login: Toolio admins view and change account links (the `custom:toolio` identity).
      case "account_links": {
        const { data, error } = await db.rpc("toolio_account_links");
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, { links: data });
      }

      case "link_account": {
        const ppEmail = requireString(input, "pp_email");
        const { data: userId, error: findError } = await db.rpc("toolio_find_user_id", { p_email: ppEmail });
        if (findError) return respond(statusForDbError(findError.code), { error: findError.message });
        if (!userId) return respond(404, { error: `No Project Partner account uses ${ppEmail}` });
        const { error } = await db.rpc("toolio_link_account", {
          p_user_id: userId,
          p_toolio_user_id: requireString(input, "toolio_user_id"),
          p_toolio_email: requireString(input, "toolio_email"),
        });
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, { linked: true });
      }

      case "unlink_account": {
        const toolioUserId = requireString(input, "toolio_user_id");
        const { data: links, error: linksError } = await db.rpc("toolio_account_links");
        if (linksError) return respond(statusForDbError(linksError.code), { error: linksError.message });
        const link = (links as { user_id: string; toolio_user_id: string }[]).find((l) => l.toolio_user_id === toolioUserId);
        if (!link) return respond(404, { error: "That Toolio account is not linked" });
        const { error } = await db.rpc("toolio_unlink_account", { p_user_id: link.user_id });
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, { linked: false });
      }

      // Toolio pushes linked project name / description / cover (presentation stay separate DBs).
      case "update_project_presentation": {
        const publicKey = requireString(input, "public_key");
        const fields: Record<string, string | null> = {};
        if (Object.prototype.hasOwnProperty.call(input, "name")) {
          const name = optionalString(input, "name");
          if (name === null) return respond(400, { error: "name cannot be empty" });
          fields.name = name;
        }
        if (Object.prototype.hasOwnProperty.call(input, "description")) {
          fields.description = optionalString(input, "description");
        }
        if (Object.prototype.hasOwnProperty.call(input, "cover_image")) {
          fields.cover_image = optionalString(input, "cover_image");
        }
        if (Object.keys(fields).length === 0) {
          return respond(400, { error: "At least one of name, description, cover_image is required" });
        }
        const { data, error } = await db.rpc("vocab_update_project_presentation", {
          p_key: publicKey,
          p_fields: fields,
          p_updated_by: optionalString(input, "updated_by"),
        });
        if (error) return respond(statusForDbError(error.code), { error: error.message });
        return respond(200, data);
      }

      // Run rental attribution: Toolio registers an order against a PP handoff token.
      case "register_rental_order": {
        const handoffToken = requireString(input, "handoff_token");
        const toolioOrderId = requireString(input, "toolio_order_id");
        const status = requireString(input, "status");
        if (status !== "placed" && status !== "fulfilled" && status !== "cancelled") {
          return respond(400, { error: "status must be placed, fulfilled, or cancelled" });
        }
        const placedAtRaw = input.placed_at;
        if (typeof placedAtRaw !== "string" || !placedAtRaw.trim()) {
          return respond(400, { error: "placed_at is required" });
        }
        const placedAt = new Date(placedAtRaw);
        if (Number.isNaN(placedAt.getTime())) return respond(400, { error: "placed_at must be an ISO timestamp" });

        const { data: handoff, error: handoffError } = await db
          .from("project_run_toolio_handoffs")
          .select("id, project_run_id, expires_at, consumed_at")
          .eq("token", handoffToken)
          .maybeSingle();
        if (handoffError) return respond(400, { error: handoffError.message });
        if (!handoff) return respond(404, { error: "Unknown handoff token" });
        if (new Date(handoff.expires_at as string).getTime() < Date.now()) {
          return respond(410, { error: "Handoff token expired" });
        }

        const rawSummary = input.raw_summary;
        const summary =
          rawSummary === undefined || rawSummary === null
            ? null
            : typeof rawSummary === "object" && !Array.isArray(rawSummary)
              ? rawSummary
              : null;
        if (rawSummary !== undefined && rawSummary !== null && summary === null) {
          return respond(400, { error: "raw_summary must be an object when provided" });
        }

        const nowIso = new Date().toISOString();
        const { data: existing, error: existingError } = await db
          .from("project_run_toolio_orders")
          .select("id, handoff_id")
          .eq("toolio_order_id", toolioOrderId)
          .maybeSingle();
        if (existingError) return respond(400, { error: existingError.message });

        // One handoff links one order: no reuse for a second order, no moving an order between handoffs.
        const rejection = rentalOrderRejection(
          { id: handoff.id as string, consumed_at: (handoff.consumed_at as string | null) ?? null },
          existing ? { handoff_id: (existing.handoff_id as string | null) ?? null } : null,
        );
        if (rejection) return respond(409, { error: rejection });

        if (existing) {
          const updatePayload: Record<string, unknown> = {
            status,
            updated_at: nowIso,
          };
          if (summary !== null) updatePayload.raw_summary = summary;
          const { data: updated, error: updateError } = await db
            .from("project_run_toolio_orders")
            .update(updatePayload)
            .eq("id", existing.id)
            .select("id, project_run_id, toolio_order_id, status, placed_at, updated_at")
            .single();
          if (updateError) return respond(400, { error: updateError.message });
          if (!handoff.consumed_at && (status === "placed" || status === "fulfilled")) {
            await db
              .from("project_run_toolio_handoffs")
              .update({ consumed_at: nowIso })
              .eq("id", handoff.id)
              .is("consumed_at", null);
          }
          return respond(200, updated);
        }

        const { data: inserted, error: insertError } = await db
          .from("project_run_toolio_orders")
          .insert({
            project_run_id: handoff.project_run_id,
            toolio_order_id: toolioOrderId,
            handoff_id: handoff.id,
            status,
            placed_at: placedAt.toISOString(),
            updated_at: nowIso,
            raw_summary: summary,
          })
          .select("id, project_run_id, toolio_order_id, status, placed_at, updated_at")
          .single();
        if (insertError) return respond(statusForDbError(insertError.code), { error: insertError.message });

        if (status === "placed" || status === "fulfilled") {
          await db
            .from("project_run_toolio_handoffs")
            .update({ consumed_at: nowIso })
            .eq("id", handoff.id)
            .is("consumed_at", null);
        }

        return respond(201, inserted);
      }

      default:
        return respond(400, { error: "Unknown or missing action" });
    }
  } catch (error) {
    return respond(400, { error: error instanceof Error ? error.message : String(error) });
  }
});
