# pi-egm

Pi package for Elephant-Goldfish Model design skills and
fresh, read-only reviewer processes. Registers `egm_review`, never `subagent`.
An existing subagent extension can remain installed.

## Install

Requires Pi 1.5.2 or newer and Node.js 22.19.0 or newer.

### From GitHub

```sh
pi install git:github.com/letitbevi/pi-egm
```

Run `/reload` or start a new Pi session after installation. Install only one
copy of pi-egm; remove any existing local pi-egm registration before switching
to the GitHub source. Existing checkout users can keep using their local copy.

### From a local checkout

From the repository root, install the local directory:

```sh
pi install "$PWD"
```

Pi loads local packages in place. Keep the checkout at a permanent path. No build
or npm dependency installation is needed for normal use; Pi supplies the runtime
peers. Development dependencies are only needed for the checks below.

Install only one copy of pi-egm. If the earlier archive copy is already installed
at `~/.pi/agent/local/pi-egm`, remove that registration before installing this
checkout:

```sh
pi remove ~/.pi/agent/local/pi-egm
pi install "$PWD"
```

### From an archive

Alternatively, extract the package archive into a permanent directory, then
install that directory:

```sh
mkdir -p ~/.pi/agent/local/pi-egm
tar -xzf pi-egm-0.1.0.tgz -C ~/.pi/agent/local/pi-egm --strip-components=1
pi install ~/.pi/agent/local/pi-egm
```

Run `/reload` or start a new Pi session, then:

```text
/skill:egm-review docs/design.md
```

All eight upstream EGM skills and their referenced runtime resources are bundled.
No network download, install script, global agent files, or Pi source checkout
is needed. Host-provided peers are resolved by Pi's extension loader.
The GitHub source is public. The package is not yet published to npm;
`private: true` prevents accidental npm publication. Listing in the
[Pi package catalog](https://pi.dev/packages) requires an npm release with the
existing `pi-package` keyword.

If the upstream EGM package is already installed, disable its skills in `pi config`
to avoid duplicate skill names. If migrating from the earlier manual integration,
move its `extensions/egm.ts`, `extensions/egm-subagent/`, and eight `agents/egm-*.md`
adapters to a backup directory outside resource discovery. Preserve unrelated
subagent extensions and agents. This package replaces those EGM files.

## Reviewer execution

The root model uses `egm_review` with a reviewer name, explicit task, and output
directory. The selected model and thinking level carry over; conversation history
does not. Reviewers start with no extensions, MCP, skills, prompt templates,
themes, or user/project instruction-file discovery. Their built-in tool allowlist
is `read,grep,find,ls`. Authentication uses Pi's normal configuration. Providers
that require a custom provider extension are not supported in these children.
Both system-prompt inputs are explicit, so global and project `SYSTEM.md` and
`APPEND_SYSTEM.md` cannot replace or append reviewer instructions. Tasks use stdin,
avoiding operating-system argument limits and task exposure in process listings.

Each completed report is saved verbatim to a unique
`<outputDir>/<reviewer>-<suffix>/report.md` before the tool returns. All final text
blocks are preserved, including both comprehension paraphrases. The parent may
summarize findings separately; raw reports remain intact. Failures, empty output,
and cancellation do not create a successful report. A model can still report
missing files or incomplete analysis in its text; the parent must treat that as
an incomplete review.

Only Pi's normal `stop` completion is accepted. Other stop reasons retain any
final text as incomplete evidence. The host reserves a private, unique report
file before starting a reviewer. If a later write fails, the error result retains
the complete generated text in both its tool response and details for recovery.
Cancellation sends SIGTERM, escalates to SIGKILL after five seconds if needed,
and waits for the child to close. Cancellation during report saving or cleanup
returns an aborted result; any saved evidence remains available. Cleanup errors
are warnings and cannot hide the report. Cancellation cannot undo model charges
or filesystem writes already made.

The parent follows EGM stages 5 through 9 sequentially. Only reviewers within
one stage may run concurrently. It coordinates directly rather than nesting an
EGM synthesizer. Reviewers cannot run tools that write files; the host saves their
returned text. Full workflow order and review quality remain model-driven.
Context isolation does not restrict filesystem reads to a sandbox.

## Sources and updates

The unchanged EGM runtime bundle is pinned to commit
`c01b71c8cdd099c96a403743a0c18f29e1d2f738` from
https://github.com/google/elephant-goldfish-model (Apache-2.0).
It is not an official Google or Pi integration. See THIRD_PARTY_NOTICES.md.
Update the bundle deliberately and rerun installation and live review checks;
`pi update` does not modify a local directory package. To update a GitHub
installation, run `pi update git:github.com/letitbevi/pi-egm`.

## Development

Source is under `src/`, independent of Pi's optional subagent example changes.
The repository and archive include pinned development dependencies and `npm-shrinkwrap.json`
(npm excludes `package-lock.json` from archives). No Pi source checkout is needed:

```sh
npm ci --ignore-scripts
npm run check
node --test test/reviewer.test.mjs
```

Tests use real child processes and Pi's resource loader with deterministic JSON
responses, no paid model calls. Development uses Pi 1.8.0; runtime compatibility
is also checked on Pi 1.5.2. The development lock does not upgrade the user's Pi.
Pack without lifecycle scripts: `npm pack --ignore-scripts`.
Run a live review separately using your configured model, and verify the saved
raw reports and isolation evidence before distributing changes.

To remove a checkout installation, run `pi remove "$PWD"` from its repository
root, then `/reload`. For the archive installation above, use
`pi remove ~/.pi/agent/local/pi-egm`. This does not require changing or removing
another subagent tool.

To remove a GitHub installation: `pi remove git:github.com/letitbevi/pi-egm`.
