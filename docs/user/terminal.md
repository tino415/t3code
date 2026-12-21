# Terminal history

Each terminal keeps up to 5,000 lines and 8 MiB of scrollback on its environment
server. T3 Code removes the oldest output when either limit is reached. A long
line can be shortened at the start. New terminal output is not truncated.

These limits apply when you reconnect and when T3 Code restores saved terminal
history. A client can show less scrollback than the server keeps.

On web and desktop, use Shift+PageUp and Shift+PageDown to read scrollback
without leaving terminal input. Ctrl+Shift+Home and Ctrl+Shift+End jump to the
start and latest output; use Cmd instead of Ctrl on macOS. Full-screen terminal
programs keep these navigation keys.

To copy all retained output, choose Select all in the terminal's context menu,
then copy. Cmd+A on macOS and Ctrl+Shift+A elsewhere select the same output.
Ctrl+A still moves to the beginning of shell input on Windows and Linux.
Jump to latest in the context menu returns to the current output.

In a phone browser, a key bar below the terminal gives Esc, Tab, Ctrl, Alt and
the arrow keys while the on-screen keyboard is open. Tap Ctrl or Alt, then the
next key you type or tap gets that modifier; Ctrl then V pastes the phone's
clipboard.

## Run an agent's shell block

A shell code block in an agent reply has a Run button, which types the block into an
idle drawer terminal or a new one. When the terminal you last focused is busy, for
example with an ssh session, or sits in the right panel, a second button, labelled
Run in and the terminal's name, types the block there instead. It goes to whatever runs in that
terminal, so check the name before you click.

## Send terminal output to the agent

In a terminal, Ctrl+Shift+L selects the output of the last command you ran with Enter
or a Run button, and Ctrl+Shift+Enter adds the selection to the composer. Use Cmd
instead of Ctrl on macOS. Select last output is also in the terminal's context menu.

## fish

T3 Code starts fish with `no-query-term`, avoiding startup waits for terminal
replies. This disables optional fish features that depend on those replies.
T3 Code's exported `fish_features` also hides any universal flags you set with
`set -U fish_features`.

To preserve those flags or enable queries with `query-term`, include them in
`fish_features` in the environment that launches T3 Code. A shell export applies
when you launch T3 Code from that shell; it does not configure a desktop app
launched from the Dock or Finder. Enabling queries can restore the startup wait.
