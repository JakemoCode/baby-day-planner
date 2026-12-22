import { EmptyState } from "@/components/shared/EmptyState";

/** Stands in for a page while the rollover to today keeps failing. */
export function RolloverFailed() {
  return (
    <div role="alert">
      <EmptyState title="Today has not started" body="It could not be saved. Trying again." />
    </div>
  );
}
