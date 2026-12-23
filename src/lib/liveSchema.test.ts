import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mapBudgetRequestWrite,
  mapIncidentWrite,
  normalizeBudgetRequestRow,
} from "./liveSchema";

describe("mapBudgetRequestWrite", () => {
  it("maps user_id to created_by and drops columns missing in production", () => {
    const mapped = mapBudgetRequestWrite({
      user_id: "user-1",
      title: "Fuga",
      description: "Cocina",
      category: "plumbing",
      images: ["https://example.com/a.jpg"],
      documents: ["doc.pdf"],
      published_at: "2026-01-01T00:00:00Z",
      expires_at: "2026-02-01T00:00:00Z",
      quotes_count: 3,
      property_id: "prop-1",
      status: "pending",
    });

    assert.equal(mapped.created_by, "user-1");
    assert.equal(mapped.user_id, undefined);
    assert.equal(mapped.images, undefined);
    assert.equal(mapped.documents, undefined);
    assert.equal(mapped.published_at, undefined);
    assert.equal(mapped.expires_at, undefined);
    assert.equal(mapped.quotes_count, undefined);
    assert.equal(mapped.title, "Fuga");
    assert.equal(mapped.property_id, "prop-1");
    assert.equal(mapped.status, "pending");
  });

  it("keeps an explicit created_by value", () => {
    const mapped = mapBudgetRequestWrite({
      created_by: "owner-2",
      user_id: "other",
      title: "Pintura",
      description: "Patio",
    });
    assert.equal(mapped.created_by, "owner-2");
  });
});

describe("normalizeBudgetRequestRow", () => {
  it("exposes created_by as user_id for the existing UI", () => {
    const row = normalizeBudgetRequestRow({
      id: "req-1",
      created_by: "user-9",
      title: "Limpieza",
    });
    assert.equal(row?.user_id, "user-9");
    assert.equal(row?.created_by, "user-9");
  });
});

describe("mapIncidentWrite", () => {
  it("removes special_requirements and keeps the unit in work_location", () => {
    const mapped = mapIncidentWrite({
      title: "Ascensor",
      community_id: "community-1",
      work_location: "Portal 2",
      special_requirements: "Unidad: 3B",
    });
    assert.equal(mapped.special_requirements, undefined);
    assert.equal(mapped.work_location, "Portal 2 (Unidad: 3B)");
    assert.equal(mapped.community_id, "community-1");
  });
});
