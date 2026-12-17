# Import browser sessions

Import cookies from another browser into the desktop app's [preview browser](./browser.md) so you can reuse existing signed-in sessions.

## Import a profile

1. Close the source browser.
2. Open **Settings → Browser → Browser profiles → Add profile** and choose a browser under **Import from**.
3. Allow any OS keyring unlock prompt.

This is a one-time copy—later login changes stay separate, and some sites may still require signing in again.

## Platform notes

- **macOS (Safari)**: Requires temporary **Full Disk Access** (grant in System Settings, quit/reopen T3 Code if macOS requires it, then reopen the import wizard). You can revoke Full Disk Access afterward.
- **Windows**: Supports Firefox, Zen, and Helium profiles using standard encryption. Other Chromium browsers use app-bound encryption and cannot be imported.
- Partitioned cookies are skipped on all platforms. Administrators can disable cookie import via [managed policy](./managed-policy.md#other-capabilities).

## Passkeys on a T3 server

When the preview browser runs on a T3 server instead of in the desktop app, it has a
passkey authenticator of its own, so an agent can register a passkey on a site and sign
in with it without a prompt.

A passkey made in a browser profile is saved with that profile and deleted when you clear
the profile. A tab an agent opens without a profile, or an incognito tab, keeps its passkey
only until it closes. These passkeys exist only inside T3 Code: they are not your own
passkeys and are not synced.
