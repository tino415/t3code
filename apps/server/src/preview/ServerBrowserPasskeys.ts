// oxlint-disable effecttsgo/node-builtin-import -- Owns Playwright resources outside the Effect runtime.
import * as Function from "effect/Function";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeUtil from "node:util";
import type { BrowserContext, CDPSession } from "playwright-core";

// playwright-core's package exports hide `types/protocol`, so the CDP type is read off `send`.
declare const anyCdpSession: CDPSession;
type Credential = Awaited<
  ReturnType<typeof anyCdpSession.send<"WebAuthn.getCredentials">>
>["credentials"][number];

/** Chromium gives each page its own authenticator, so one context's pages share passkeys through here. */
export class ServerBrowserPasskeys {
  private readonly sets = new WeakMap<BrowserContext, PasskeySet>();
  private readonly files = new Map<string, PasskeySet>();
  private readonly onSaveFailed: (cause: unknown) => void;

  constructor(onSaveFailed: (cause: unknown) => void) {
    this.onSaveFailed = onSaveFailed;
  }

  saveTo(context: BrowserContext, file: string) {
    const set = new PasskeySet(
      file,
      this.files.get(file)?.close() ?? Promise.resolve(),
      this.onSaveFailed,
    );
    this.files.set(file, set);
    this.track(context, set);
  }

  attach(context: BrowserContext, cdp: CDPSession) {
    const set =
      this.sets.get(context) ??
      this.track(context, new PasskeySet(null, Promise.resolve(), this.onSaveFailed));
    return set.attach(cdp);
  }

  synced(context: BrowserContext) {
    return this.sets.get(context)?.synced() ?? Promise.resolve();
  }

  close(context: BrowserContext) {
    return this.sets.get(context)?.close() ?? Promise.resolve();
  }

  private track(context: BrowserContext, set: PasskeySet) {
    this.sets.set(context, set);
    context.on("close", () => void set.close());
    return set;
  }
}

interface Tab {
  readonly authenticatorId: string;
  /** Chromium reports our own removals as deletions; these are the ones in flight. */
  readonly replacing: Set<string>;
  queue: Promise<void>;
}

class PasskeySet {
  private readonly credentials = new Map<string, Credential>();
  private readonly tabs = new Map<CDPSession, Tab>();
  private loaded: Promise<void> | undefined;
  private saving = Promise.resolve();
  private work = Promise.resolve();
  private closed = false;

  private readonly file: string | null;
  private readonly previousSave: Promise<void>;
  private readonly onSaveFailed: (cause: unknown) => void;

  constructor(
    file: string | null,
    previousSave: Promise<void>,
    onSaveFailed: (cause: unknown) => void,
  ) {
    this.file = file;
    this.previousSave = previousSave;
    this.onSaveFailed = onSaveFailed;
  }

  async attach(cdp: CDPSession) {
    await this.loadOnce();
    await cdp.send("WebAuthn.enable", { enableUI: false });
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    const tab: Tab = { authenticatorId, replacing: new Set(), queue: Promise.resolve() };
    this.tabs.set(cdp, tab);
    cdp.on("close", () => this.tabs.delete(cdp));
    cdp.on("WebAuthn.credentialAdded", ({ credential }) => this.put(cdp, credential));
    cdp.on("WebAuthn.credentialAsserted", ({ credential }) => this.put(cdp, credential));
    cdp.on("WebAuthn.credentialUpdated", ({ credential }) => this.put(cdp, credential));
    cdp.on("WebAuthn.credentialDeleted", ({ credentialId }) => {
      if (!tab.replacing.has(credentialId)) this.remove(cdp, credentialId);
    });
    for (const credential of this.credentials.values()) this.copy(cdp, tab, credential);
    await tab.queue;
  }

  async synced() {
    let work: Promise<void>;
    do {
      work = this.work;
      await work;
    } while (work !== this.work);
  }

  close() {
    this.closed = true;
    return this.saving;
  }

  private put(source: CDPSession, credential: Credential) {
    if (this.closed) return;
    if (NodeUtil.isDeepStrictEqual(this.credentials.get(credential.credentialId), credential)) {
      return;
    }
    this.credentials.set(credential.credentialId, credential);
    for (const [cdp, tab] of this.tabs) if (cdp !== source) this.copy(cdp, tab, credential);
    this.save();
  }

  private remove(source: CDPSession, credentialId: string) {
    if (this.closed || !this.credentials.delete(credentialId)) return;
    for (const [cdp, tab] of this.tabs) {
      if (cdp === source) continue;
      const { authenticatorId } = tab;
      this.enqueue(tab, () =>
        cdp.send("WebAuthn.removeCredential", { authenticatorId, credentialId }),
      );
    }
    this.save();
  }

  /** Chromium refuses to add an ID the page holds, and a closed page refuses any. */
  private copy(cdp: CDPSession, tab: Tab, credential: Credential) {
    const { authenticatorId } = tab;
    const { credentialId } = credential;
    this.enqueue(tab, async () => {
      tab.replacing.add(credentialId);
      try {
        await cdp
          .send("WebAuthn.removeCredential", { authenticatorId, credentialId })
          .catch(Function.constVoid);
        await cdp.send("WebAuthn.addCredential", { authenticatorId, credential });
      } finally {
        tab.replacing.delete(credentialId);
      }
    });
  }

  private enqueue(tab: Tab, change: () => Promise<unknown>) {
    tab.queue = tab.queue.then(change).then(Function.constVoid, Function.constVoid);
    this.wait(tab.queue);
  }

  private save() {
    const file = this.file;
    if (file === null) return;
    const credentials = [...this.credentials.values()];
    this.saving = this.saving.then(() => write(file, credentials)).catch(this.onSaveFailed);
    this.wait(this.saving);
  }

  private wait(promise: Promise<void>) {
    this.work = Promise.all([this.work, promise]).then(Function.constVoid);
  }

  private loadOnce() {
    this.loaded ??= this.load().catch((cause: unknown) => {
      this.loaded = undefined;
      throw cause;
    });
    return this.loaded;
  }

  private async load() {
    await this.previousSave;
    if (this.file === null) return;
    for (const credential of await readCredentials(this.file)) {
      this.credentials.set(credential.credentialId, credential);
    }
  }
}

/** The folder is not recreated: a missing one means its profile was cleared. */
const write = async (file: string, credentials: ReadonlyArray<Credential>) => {
  const temporary = `${file}.${NodeCrypto.randomUUID()}.tmp`;
  try {
    await NodeFSP.writeFile(temporary, JSON.stringify({ version: 1, credentials }), {
      mode: 0o600,
    });
    await NodeFSP.rename(temporary, file);
  } catch (cause) {
    if (!isMissing(cause)) throw cause;
  } finally {
    await NodeFSP.rm(temporary, { force: true });
  }
};

/** Refuses a file it cannot read, so the next save does not overwrite its passkeys; skips entries that are not passkeys. */
const readCredentials = async (file: string): Promise<ReadonlyArray<Credential>> => {
  const text = await NodeFSP.readFile(file, "utf8").catch((cause: unknown) => {
    if (isMissing(cause)) return null;
    throw cause;
  });
  if (text === null) return [];
  const stored: unknown = JSON.parse(text);
  if (
    typeof stored === "object" &&
    stored !== null &&
    "version" in stored &&
    stored.version === 1 &&
    "credentials" in stored &&
    Array.isArray(stored.credentials)
  ) {
    return stored.credentials.filter(isCredential);
  }
  throw new Error(`${file} is not a version 1 passkey file.`);
};

const isMissing = (cause: unknown) =>
  cause instanceof Error && "code" in cause && cause.code === "ENOENT";

const isCredential = (entry: unknown): entry is Credential =>
  typeof entry === "object" &&
  entry !== null &&
  "credentialId" in entry &&
  typeof entry.credentialId === "string" &&
  "isResidentCredential" in entry &&
  typeof entry.isResidentCredential === "boolean" &&
  "privateKey" in entry &&
  typeof entry.privateKey === "string" &&
  "signCount" in entry &&
  typeof entry.signCount === "number";
