import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { rentalOrderRejection } from "./rentalOrder.ts";

Deno.test("a fresh handoff accepts its first order", () => {
  assertEquals(rentalOrderRejection({ id: "h1", consumed_at: null }, null), null);
});

Deno.test("a used handoff refuses a second, different order", () => {
  assertEquals(
    rentalOrderRejection({ id: "h1", consumed_at: "2026-12-01T00:00:00Z" }, null),
    "Handoff token already used",
  );
});

Deno.test("the order a handoff belongs to can still change status", () => {
  assertEquals(
    rentalOrderRejection({ id: "h1", consumed_at: "2026-12-01T00:00:00Z" }, { handoff_id: "h1" }),
    null,
  );
});

Deno.test("an existing order cannot be moved to another handoff", () => {
  assertEquals(
    rentalOrderRejection({ id: "h2", consumed_at: null }, { handoff_id: "h1" }),
    "This order is linked to a different handoff",
  );
  assertEquals(
    rentalOrderRejection({ id: "h2", consumed_at: null }, { handoff_id: null }),
    "This order is linked to a different handoff",
  );
});
