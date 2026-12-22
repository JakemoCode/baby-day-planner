// @vitest-environment node
import { describe, expect, it, beforeAll, beforeEach, afterAll } from "vitest";
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { consumeInvite, createInvite, loadInvite } from "../../src/v3/repositories/invites";
import {
  startTestEnv,
  seedAllowedUser,
  ALLOWED_USER,
  FORBIDDEN_USER,
} from "./firestore-test-utils";

describe("Firestore security rules", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await startTestEnv();
  });
  afterAll(async () => {
    await env.cleanup();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    // Allowlist removed; isolation relies on canAccessChild. Seed Jake→c1 for link-based tests.
    await seedAllowedUser(env, ALLOWED_USER.uid, ["c1"]);
  });

  it("denies reads to unauthenticated users", async () => {
    const ctx = env.unauthenticatedContext();
    await assertFails(getDoc(doc(ctx.firestore(), "children/c1/settings/current")));
  });

  it("denies reads to authenticated users without canAccessChild access", async () => {
    // Signed-in stranger: user doc doesn't list c1 and they didn't create it.
    const ctx = env.authenticatedContext(FORBIDDEN_USER.uid, { email: FORBIDDEN_USER.email });
    await assertFails(getDoc(doc(ctx.firestore(), "children/c1/settings/current")));
  });

  it("permits reads to users linked via canAccessChild", async () => {
    const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
    await assertSucceeds(getDoc(doc(ctx.firestore(), "children/c1/settings/current")));
  });

  it("denies day create with mismatched childId", async () => {
    const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
    await assertFails(
      setDoc(doc(ctx.firestore(), "children/c1/days/d1"), {
        id: "d1",
        childId: "OTHER",
        date: "2026-05-05",
        status: "active",
        createdAt: "2026-05-05T07:00:00Z",
      }),
    );
  });

  it("permits day create with correct shape", async () => {
    const ctx = env.authenticatedContext(ALLOWED_USER.uid, { email: ALLOWED_USER.email });
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), "children/c1/days/d1"), {
        id: "d1",
        childId: "c1",
        date: "2026-05-05",
        status: "active",
        createdAt: "2026-05-05T07:00:00Z",
      }),
    );
  });
});

describe("Firestore security rules: users/{uid}.childIds", () => {
  const JAKE = ALLOWED_USER;
  const STRANGER = FORBIDDEN_USER;
  const HOUR = 60 * 60 * 1000;

  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await startTestEnv();
  });
  afterAll(async () => {
    await env.cleanup();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await seedAllowedUser(env, JAKE.uid, ["c1", "c2"]);
    await seed("children/c1", { id: "c1", createdBy: JAKE.uid });
    await seed("children/c2", { id: "c2", createdBy: JAKE.uid });
  });

  function dbAs(user: { uid: string; email: string }): Firestore {
    const ctx = env.authenticatedContext(user.uid, { email: user.email });
    return ctx.firestore() as unknown as Firestore;
  }

  async function seed(path: string, data: Record<string, unknown>): Promise<void> {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, path), data);
    });
  }

  function seedInvite(token: string, overrides: Record<string, unknown> = {}): Promise<void> {
    const now = Date.now();
    return seed(`invites/${token}`, {
      token,
      childId: "c1",
      createdBy: JAKE.uid,
      createdAt: now - HOUR,
      expiresAt: now + HOUR,
      ...overrides,
    });
  }

  /** The user doc and invite writes `consumeInvite` commits together, with chosen childIds. */
  function claim(db: Firestore, token: string, childIds: string[]): Promise<void> {
    const batch = writeBatch(db);
    batch.set(doc(db, `users/${STRANGER.uid}`), {
      uid: STRANGER.uid,
      childIds,
      createdAt: 0,
      inviteToken: token,
    });
    batch.update(doc(db, `invites/${token}`), {
      consumedBy: STRANGER.uid,
      consumedAt: Date.now(),
    });
    return batch.commit();
  }

  /** Same docs in the same order as `WelcomePage.submit`. */
  function onboard(
    db: Firestore,
    user: { uid: string },
    childId: string,
    childIds: string[],
  ): Promise<void> {
    const batch = writeBatch(db);
    batch.set(doc(db, `children/${childId}`), {
      id: childId,
      displayName: "Aden",
      dateOfBirth: "2025-04-10",
      createdAt: 0,
      createdBy: user.uid,
    });
    batch.set(doc(db, `children/${childId}/settings/current`), { childId });
    batch.set(doc(db, `users/${user.uid}`), { uid: user.uid, childIds, createdAt: 0 });
    batch.set(doc(db, `children/${childId}/days/d1`), {
      id: "d1",
      childId,
      date: "2026-05-05",
      status: "active",
    });
    return batch.commit();
  }

  describe("denies gaining a child without an invite", () => {
    it("on an existing user doc", async () => {
      await seedAllowedUser(env, STRANGER.uid, []);
      const db = dbAs(STRANGER);
      await assertFails(updateDoc(doc(db, `users/${STRANGER.uid}`), { childIds: ["c1"] }));
      await assertFails(getDoc(doc(db, "children/c1")));
    });

    it("on a new user doc", async () => {
      await assertFails(
        setDoc(doc(dbAs(STRANGER), `users/${STRANGER.uid}`), {
          uid: STRANGER.uid,
          childIds: ["c1"],
          createdAt: 0,
        }),
      );
    });

    it("as a map, which the `in` check would also accept", async () => {
      await assertFails(
        setDoc(doc(dbAs(STRANGER), `users/${STRANGER.uid}`), {
          uid: STRANGER.uid,
          childIds: { c1: true },
          createdAt: 0,
        }),
      );
    });

    it("alongside a child the user is creating", async () => {
      await assertFails(onboard(dbAs(STRANGER), STRANGER, "mine", ["c1", "mine"]));
      await assertFails(onboard(dbAs(STRANGER), STRANGER, "mine", ["mine", "c1"]));
    });
  });

  describe("denies misusing an invite", () => {
    it("finding one by listing them", async () => {
      await seedInvite("tok");
      const invites = collection(dbAs(STRANGER), "invites");
      await assertFails(getDocs(invites));
      await assertFails(getDocs(query(invites, where("childId", "==", "c1"))));
    });

    it("naming one without consuming it", async () => {
      await seedInvite("tok");
      await assertFails(
        setDoc(doc(dbAs(STRANGER), `users/${STRANGER.uid}`), {
          uid: STRANGER.uid,
          childIds: ["c1"],
          createdAt: 0,
          inviteToken: "tok",
        }),
      );
    });

    it("rejoining with one this user consumed earlier", async () => {
      await seedInvite("tok", { consumedBy: STRANGER.uid, consumedAt: 1 });
      await seed(`users/${STRANGER.uid}`, { uid: STRANGER.uid, childIds: [], inviteToken: "tok" });
      await assertFails(
        updateDoc(doc(dbAs(STRANGER), `users/${STRANGER.uid}`), { childIds: ["c1"] }),
      );
    });

    it("claiming a different child, or an extra one", async () => {
      await seedInvite("tok");
      await assertFails(claim(dbAs(STRANGER), "tok", ["c2"]));
      await assertFails(claim(dbAs(STRANGER), "tok", ["c2", "c1"]));
      await assertFails(claim(dbAs(STRANGER), "tok", ["c1", "c2"]));
    });

    it("claiming after it expired", async () => {
      await seedInvite("tok", { expiresAt: Date.now() - HOUR });
      await assertFails(claim(dbAs(STRANGER), "tok", ["c1"]));
    });

    it("claiming one somebody else consumed", async () => {
      await seedInvite("tok", { consumedBy: "someone-else", consumedAt: 1 });
      await assertFails(claim(dbAs(STRANGER), "tok", ["c1"]));
    });
  });

  describe("keeps the app's own writes working", () => {
    it("onboarding, for a user with no doc", async () => {
      const db = dbAs(STRANGER);
      await assertSucceeds(onboard(db, STRANGER, "mine", ["mine"]));
      await assertSucceeds(getDoc(doc(db, "children/mine/settings/current")));
    });

    it("onboarding, for a user whose doc has no children yet", async () => {
      await seedAllowedUser(env, STRANGER.uid, []);
      await assertSucceeds(onboard(dbAs(STRANGER), STRANGER, "mine", ["mine"]));
    });

    it("accepting an invite, for a user with no doc", async () => {
      await seedInvite("tok");
      const db = dbAs(STRANGER);
      await assertSucceeds(consumeInvite(db, "tok", STRANGER.uid));
      await assertSucceeds(getDoc(doc(db, "children/c1")));
    });

    it("minting an invite, opening it by token and accepting it", async () => {
      const now = Date.now();
      await assertSucceeds(
        createInvite(dbAs(JAKE), {
          token: "tok",
          childId: "c1",
          createdBy: JAKE.uid,
          createdAt: now,
          expiresAt: now + HOUR,
        }),
      );
      const db = dbAs(STRANGER);
      await assertFails(getDoc(doc(db, "children/c1")));
      expect((await loadInvite(db, "tok"))?.childId).toBe("c1");
      await assertSucceeds(consumeInvite(db, "tok", STRANGER.uid));
      await assertSucceeds(getDoc(doc(db, "children/c1")));
      expect((await loadInvite(dbAs(JAKE), "tok"))?.consumedBy).toBe(STRANGER.uid);
    });

    it("accepting a second invite, for a user who joined through a first", async () => {
      await seedInvite("tok1");
      await seedInvite("tok2", { childId: "c2" });
      const db = dbAs(STRANGER);
      await assertSucceeds(consumeInvite(db, "tok1", STRANGER.uid));
      await assertSucceeds(consumeInvite(db, "tok2", STRANGER.uid));
      await assertSucceeds(getDoc(doc(db, "children/c1")));
      await assertSucceeds(getDoc(doc(db, "children/c2")));
    });

    // The invited parent did not create the child, so only the unchanged ids allow these.
    it("editing other fields as an invited parent, with childIds unchanged", async () => {
      await seedAllowedUser(env, STRANGER.uid, ["c1", "c2"]);
      const ref = doc(dbAs(STRANGER), `users/${STRANGER.uid}`);
      await assertSucceeds(updateDoc(ref, { nickname: "Kelly" }));
      await assertSucceeds(updateDoc(ref, { nickname: deleteField() }));
    });

    it("dropping a child from your own doc as an invited parent", async () => {
      await seedAllowedUser(env, STRANGER.uid, ["c1", "c2"]);
      const ref = doc(dbAs(STRANGER), `users/${STRANGER.uid}`);
      await assertSucceeds(updateDoc(ref, { childIds: ["c1"] }));
      await assertSucceeds(updateDoc(ref, { childIds: [] }));
    });

    it("reading your own user doc, and nobody else's", async () => {
      await assertSucceeds(getDoc(doc(dbAs(JAKE), `users/${JAKE.uid}`)));
      await assertFails(getDoc(doc(dbAs(STRANGER), `users/${JAKE.uid}`)));
    });
  });
});
