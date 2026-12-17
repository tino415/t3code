# Import browser sessions

The desktop app can import cookies from another browser so you can reuse its signed-in sessions
in the preview browser.

Open **Settings → Browser → Browser profiles → Add profile**, then choose a browser under
**Import from**. Close the source browser before importing, and allow an operating-system keyring
unlock prompt if one appears.

This is a one-time copy. Later login changes stay separate between the two browsers, and some
sites may still require you to sign in again.

On macOS, Safari imports need Full Disk Access. Choose **Allow**, drag T3 Code into the
System Settings permission list, and turn access on. **Continue** becomes available when access
is detected. macOS may require you to quit and reopen T3 Code before the grant applies; reopen
the import wizard afterward. You can revoke Full Disk Access once the import is done.

On Windows, import supports Firefox, Zen, and Helium profiles that use standard profile encryption.
Other Chromium-based browsers use app-bound encryption and cannot be imported. Partitioned cookies
are skipped on all platforms.

## Passkeys on a T3 server

When the preview browser runs on a T3 server instead of in the desktop app, it has a
passkey authenticator of its own, so an agent can register a passkey on a site and sign
in with it without a prompt.

A passkey made in a browser profile is saved with that profile and deleted when you clear
the profile. A tab an agent opens without a profile, or an incognito tab, keeps its passkey
only until it closes. These passkeys exist only inside T3 Code: they are not your own
passkeys and are not synced.
