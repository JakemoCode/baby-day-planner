import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Firestore from "firebase/firestore";

type Snap = {
  exists: () => boolean;
  data: () => unknown;
  metadata: { hasPendingWrites: boolean };
};
type Listener = { path: string; includeMetadataChanges: boolean; next: (snap: Snap) => void };

let listeners: Listener[] = [];

vi.mock("firebase/firestore", async () => {
  const actual = await vi.importActual<typeof Firestore>("firebase/firestore");
  return {
    ...actual,
    doc: (_db: unknown, path: string) => ({ path, withConverter: () => ({ path }) }),
    onSnapshot: (ref: { path: string }, ...rest: unknown[]) => {
      const next = rest.at(-1) as Listener["next"];
      const options = rest.length > 1 ? (rest[0] as { includeMetadataChanges?: boolean }) : {};
      const listener = {
        path: ref.path,
        includeMetadataChanges: options.includeMetadataChanges ?? false,
        next,
      };
      listeners.push(listener);
      return () => {
        listeners = listeners.filter((l) => l !== listener);
      };
    },
  };
});
vi.mock("@/lib/firebase/client", () => ({ db: {} }));
vi.mock("@/lib/auth/useAuth", () => ({
  useAuth: () => ({ status: "authorized", user: { uid: "uid-1" } }),
}));

import { useChildResolution } from "./ChildProvider";

const USER = { uid: "uid-1", childIds: ["child-1"], createdAt: 1 };
const CHILD = {
  id: "child-1",
  displayName: "Test Baby",
  dateOfBirth: "2026-06-01",
  createdAt: 1,
  createdBy: "uid-1",
};

function deliver(to: Listener[], data: unknown, hasPendingWrites: boolean) {
  act(() =>
    to.forEach((l) =>
      l.next({ exists: () => data !== null, data: () => data, metadata: { hasPendingWrites } }),
    ),
  );
}

const at = (path: string) => listeners.filter((l) => l.path === path);
const emit = (path: string, data: unknown) => deliver(at(path), data, false);
const echoLocalWrite = (path: string, data: unknown) => deliver(at(path), data, true);
// An ack leaves the data unchanged, so Firestore reports it only to listeners
// that asked for metadata changes.
const acknowledge = (path: string, data: unknown) =>
  deliver(
    at(path).filter((l) => l.includeMetadataChanges),
    data,
    false,
  );
const listenedPaths = () => listeners.map((l) => l.path);

describe("useChildResolution", () => {
  beforeEach(() => {
    listeners = [];
  });

  it("does not listen to the child until the server has the batch that creates it", () => {
    const { result } = renderHook(() => useChildResolution());
    emit("users/uid-1", null);
    expect(result.current.status).toBe("no-user-doc");

    echoLocalWrite("users/uid-1", USER);
    expect(listenedPaths()).toEqual(["users/uid-1"]);
    expect(result.current.status).toBe("no-user-doc");

    acknowledge("users/uid-1", USER);
    expect(listenedPaths()).toEqual(["users/uid-1", "children/child-1"]);
    emit("children/child-1", CHILD);
    expect(result.current).toEqual({ status: "ready", child: CHILD });
  });
});
