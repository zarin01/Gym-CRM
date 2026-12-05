import { test } from "node:test";
import assert from "node:assert/strict";
import { can, invitableRoles, permissions } from "../src/permissions.ts";

test("owners can do everything", () => {
  for (const p of Object.keys(permissions) as (keyof typeof permissions)[]) assert.ok(can(["owner"], p), p);
});

test("members can only book for themselves", () => {
  const allowed = (Object.keys(permissions) as (keyof typeof permissions)[]).filter((p) => can(["member"], p));
  assert.deepEqual(allowed, ["self.book"]);
});

test("coaches can't see money", () => {
  assert.equal(can(["coach"], "billing.view"), false);
  assert.equal(can(["coach"], "revenue.view"), false);
  assert.equal(can(["coach"], "ranks.record"), true);
});

test("invitable roles never exceed the inviter", () => {
  assert.deepEqual(invitableRoles(["member"]), []);
  assert.deepEqual(invitableRoles(["front_desk"]), ["member"]);
  assert.ok(!invitableRoles(["admin"]).includes("owner"));
  assert.ok(invitableRoles(["owner"]).includes("owner"));
});
