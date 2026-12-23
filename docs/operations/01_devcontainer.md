# Dev container

`.devcontainer/` provides a Linux development environment matching CI, with `vp`, Rust, and the GitHub CLI installed and workspace dependencies prepared before you attach. Open the repo in VS Code ("Reopen in Container") or create a GitHub Codespace.

## What works

- `vp run dev` (open the printed pairing URL through the forwarded web port; in browser Codespaces, pass the forwarded origin via `T3CODE_DEV_ALLOWED_ORIGINS` if rejected).
- Linux CI checks: focused `vp test run <files>`, `vp run check <paths>`, `vp run build:desktop`, and the resource-monitor Cargo build and tests.

## State and caching

`T3CODE_HOME` points at the workspace's gitignored `.t3`. Named Docker volumes hold the pnpm store, Playwright's Chromium download (both shared across checkouts) and root `node_modules` so container rebuilds stay fast and off slow host bind mounts, and a recreated container skips the Chromium download. The system libraries `--with-deps` adds live in the image layer, not the volume. The host sees an empty `node_modules`; run tooling inside the container.

## Interrupted creation

The Dev Container CLI records that `updateContentCommand` ran before it finishes, so a first `up` that was cut off never reruns it and looks healthy while missing whatever the script had not reached. Finish it with `bash .devcontainer/update-content.sh` inside the container; the script is idempotent. The Chromium install is the last step and only warns on failure, so an outage there does not fail creation; rerun the same script to retry it.

## Git worktrees

A worktree's `.git` file names its main checkout by absolute host path, so git works in the container only when that checkout is mounted at the same path. Pass it on creation: `devcontainer up --workspace-folder "$PWD" --mount "type=bind,source=<main checkout>,target=<main checkout>"`. Mounting the checkout, not only its `.git`, keeps `git worktree prune` from dropping worktrees whose folders the container cannot see.

## Out of scope

- Windowed Electron development and mobile native builds (Xcode / Android SDK) are host-only; headless desktop bundles and static checks run in the container.
- `vp run dev --share` requires Tailscale, which is not provisioned here.

## Prebuilds

Codespaces prebuilds bake in `onCreateCommand` and `updateContentCommand` automatically. Note that prebuild snapshots exclude named caching volumes, so a prebuild-first workflow may prefer dropping the volume mounts. Outside Codespaces, push a prebuilt image with:

```bash
devcontainer build --workspace-folder . --push true --image-name <registry>/t3code-devcontainer:latest
```
