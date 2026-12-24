/** A save that was refused on purpose. Nothing was written, and the drawer shows the message. */
export class SaveRefusedError extends Error {
  override name = "SaveRefusedError";
}

/** The other phone deleted the event this save edits. Saving it would bring it back. */
export class EventDeletedError extends SaveRefusedError {
  constructor(what: string) {
    super(`This ${what} was deleted`);
  }
}

/** The save needs the server and cannot reach it. */
export class NoConnectionError extends SaveRefusedError {
  constructor() {
    super("No connection, try again");
  }
}
