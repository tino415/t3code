// oxlint-disable effecttsgo/node-builtin-import -- Drives a real Chromium against passkey files on disk.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { chromium, type Browser, type BrowserContext, type CDPSession } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import { ServerBrowserPasskeys } from "./ServerBrowserPasskeys.ts";

const SITE = "https://passkeys.test/";

const failOnSave = (cause: unknown) => {
  throw cause;
};

const REGISTER = `navigator.credentials
  .create({
    publicKey: {
      challenge: new Uint8Array(32),
      rp: { id: "passkeys.test", name: "Passkeys" },
      user: { id: new Uint8Array([1, 2, 3]), name: "agent", displayName: "Agent" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    },
  })
  .then((credential) => credential.id, (error) => ({ error: String(error) }))`;

const SIGN_IN = `navigator.credentials
  .get({
    publicKey: { challenge: new Uint8Array(32), rpId: "passkeys.test", userVerification: "required" },
    signal: AbortSignal.timeout(5000),
  })
  .then(
    (assertion) => ({
      id: assertion.id,
      signCount: new DataView(assertion.response.authenticatorData).getUint32(33),
    }),
    (error) => ({ error: String(error) }),
  )`;

describe("ServerBrowserPasskeys", () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  });
  afterAll(async () => {
    await browser?.close();
  });

  const newContext = async () => {
    const context = await browser.newContext();
    await context.route(`${SITE}**`, (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>passkeys</title>" }),
    );
    return context;
  };

  const openTab = async (passkeys: ServerBrowserPasskeys, context: BrowserContext) => {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await passkeys.attach(context, cdp);
    await page.goto(SITE);
    return { page, cdp };
  };

  const synced = async (
    passkeys: ServerBrowserPasskeys,
    context: BrowserContext,
    cdp: CDPSession,
    run: () => Promise<unknown>,
  ) => {
    const changed = new Promise((resolve) => {
      cdp.once("WebAuthn.credentialAdded", resolve);
      cdp.once("WebAuthn.credentialAsserted", resolve);
    });
    const result = await run();
    if (typeof result === "object" && result !== null && "error" in result) return result;
    await changed;
    await passkeys.synced(context);
    return result;
  };

  it("signs in from a second tab with a passkey registered in the first, the counter rising on each sign-in", async () => {
    const passkeys = new ServerBrowserPasskeys(failOnSave);
    const context = await newContext();
    try {
      const first = await openTab(passkeys, context);
      const second = await openTab(passkeys, context);
      const id = await synced(passkeys, context, first.cdp, () => first.page.evaluate(REGISTER));
      expect(id).toEqual(expect.any(String));
      expect(
        await synced(passkeys, context, second.cdp, () => second.page.evaluate(SIGN_IN)),
      ).toEqual({ id, signCount: 2 });
      expect(
        await synced(passkeys, context, first.cdp, () => first.page.evaluate(SIGN_IN)),
      ).toEqual({ id, signCount: 3 });
    } finally {
      await context.close();
    }
  });

  it("signs in with the same passkey in a context reopened on the same file, past entries that are not passkeys", async () => {
    const directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-passkeys-"));
    const file = NodePath.join(directory, "t3-passkeys.json");
    try {
      const passkeys = new ServerBrowserPasskeys(failOnSave);
      const registering = await newContext();
      passkeys.saveTo(registering, file);
      const first = await openTab(passkeys, registering);
      const second = await openTab(passkeys, registering);
      const id = await synced(passkeys, registering, first.cdp, () =>
        first.page.evaluate(REGISTER),
      );
      await synced(passkeys, registering, second.cdp, () => second.page.evaluate(SIGN_IN));
      await registering.close();
      await passkeys.close(registering);
      expect((await NodeFSP.stat(file)).mode & 0o777).toBe(0o600);
      const stored = JSON.parse(await NodeFSP.readFile(file, "utf8"));
      const unusable = [null, "passkey", { credentialId: 1 }];
      await NodeFSP.writeFile(
        file,
        JSON.stringify({ ...stored, credentials: [...unusable, ...stored.credentials] }),
      );

      const reopened = await newContext();
      try {
        passkeys.saveTo(reopened, file);
        const { page } = await openTab(passkeys, reopened);
        expect(await page.evaluate(SIGN_IN)).toEqual({ id, signCount: 3 });
      } finally {
        await reopened.close();
      }
    } finally {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
  });

  it("refuses a passkey file it cannot read instead of overwriting it", async () => {
    const directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-passkeys-"));
    const file = NodePath.join(directory, "t3-passkeys.json");
    const newer = JSON.stringify({ version: 2, passkeys: [] });
    const context = await newContext();
    try {
      await NodeFSP.writeFile(file, newer);
      const passkeys = new ServerBrowserPasskeys(failOnSave);
      passkeys.saveTo(context, file);
      const page = await context.newPage();
      await expect(passkeys.attach(context, await context.newCDPSession(page))).rejects.toThrow(
        `${file} is not a version 1 passkey file.`,
      );
      expect(await NodeFSP.readFile(file, "utf8")).toBe(newer);
      await NodeFSP.writeFile(file, JSON.stringify({ version: 1, credentials: [] }));
      await expect(
        passkeys.attach(context, await context.newCDPSession(page)),
      ).resolves.toBeUndefined();
      await context.close();
      await passkeys.close(context);
    } finally {
      await context.close();
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
  });

  it("reports a passkey file it cannot write, but not one whose profile folder was cleared", async () => {
    const directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-passkeys-"));
    const failures: Array<unknown> = [];
    const passkeys = new ServerBrowserPasskeys((cause) => failures.push(cause));
    const register = async (file: string, beforeSave: () => Promise<unknown>) => {
      const context = await newContext();
      try {
        passkeys.saveTo(context, file);
        const { page, cdp } = await openTab(passkeys, context);
        await beforeSave();
        await synced(passkeys, context, cdp, () => page.evaluate(REGISTER));
      } finally {
        await context.close();
      }
    };
    try {
      const cleared = NodePath.join(directory, "cleared");
      await NodeFSP.mkdir(cleared);
      await register(NodePath.join(cleared, "t3-passkeys.json"), () =>
        NodeFSP.rm(cleared, { recursive: true }),
      );
      expect(failures).toEqual([]);

      const occupied = NodePath.join(directory, "t3-passkeys.json");
      await register(occupied, () =>
        NodeFSP.mkdir(NodePath.join(occupied, "child"), { recursive: true }),
      );
      expect(failures).toEqual([expect.objectContaining({ code: "EISDIR" })]);
    } finally {
      await NodeFSP.rm(directory, { recursive: true, force: true });
    }
  });
});
