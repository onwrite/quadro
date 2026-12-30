# Release checklist

Publishing and tagging need the maintainer's explicit instruction. When asked only to
prepare a release, stop after "Check" and report the results.

## Prepare

- [ ] Set the same version in `packages/core`, `packages/browser`, `packages/ui`, and
      `site`. The release workflow refuses a tag that does not match the three packages.
- [ ] In [CHANGELOG.md](CHANGELOG.md), give the version its number and date, and note
      anything an existing integration must change.
- [ ] If features changed, update the package READMEs, the
      [integration guide](packages/ui/INTEGRATION.md), `site/src/docs-content.ts`, and
      `site/public/llms.txt`.
- [ ] If the milestone changed, update it in [AGENTS.md](AGENTS.md).

## Check

```sh
pnpm install --frozen-lockfile
pnpm test:browser:install
pnpm check
pnpm check:packages
```

- [ ] Both checks pass locally.
- [ ] On a machine with a supported GPU, no GPU test is skipped. Linux CI runners may skip
      them. On macOS, `WEBGL_ANGLE=metal pnpm check` selects the native graphics backend.
- [ ] The `Checks` run passes on `main` for the commit to be tagged.
- [ ] For packaging changes, inspect the archives that `pnpm check:packages --keep` leaves.

The checks do not cover real phones, real touch input beyond Chromium's emulation, screen
readers, or strict style CSP. Test those by hand when a release changes them. The demo
build's chunk-size warning comes from its inlined sample photograph, which is not published.

## Publish

After the maintainer's explicit instruction:

- [ ] Optional: start the [release workflow](.github/workflows/release.yml) by hand with
      `dry_run` on, which repeats the checks without publishing.
- [ ] Push the tag `v<version>`. The workflow repeats the checks, then waits for approval.
- [ ] The maintainer approves the `npm` environment on the workflow run's page. The workflow
      then publishes the three packages through npm trusted publishing and creates the
      GitHub release. Agents must not approve it, even when signed in as the maintainer.
- [ ] Confirm that npm shows the new version for all three packages.

The approval holds only while each package's trusted publisher on npm names the `npm`
environment. Without that, a changed copy of the workflow could publish without approval.
