# Alternative installations

Requires Pi 1.5.2 or newer and Node.js 22.19.0 or newer.

## From GitHub

```sh
pi install git:github.com/letitbevi/pi-egm
```

Run `/reload` or start a new Pi session after installation. Install only one
copy of pi-egm; remove any existing local pi-egm registration before switching
to the GitHub source. Existing checkout users can keep using their local copy.

## From a local checkout

From the repository root, install the local directory:

```sh
pi install "$PWD"
```

Pi loads local packages in place. Keep the checkout at a permanent path. No build
or npm dependency installation is needed for normal use; Pi supplies the runtime
peers. Development dependencies are only needed for the [development checks](development.md).

Install only one copy of pi-egm. If the earlier archive copy is already installed
at `~/.pi/agent/local/pi-egm`, remove that registration before installing this
checkout:

```sh
pi remove ~/.pi/agent/local/pi-egm
pi install "$PWD"
```

## From an archive

Alternatively, extract the package archive into a permanent directory, then
install that directory:

```sh
mkdir -p ~/.pi/agent/local/pi-egm
tar -xzf pi-egm-0.1.1.tgz -C ~/.pi/agent/local/pi-egm --strip-components=1
pi install ~/.pi/agent/local/pi-egm
```

## Migrate an earlier integration

If the upstream EGM package is already installed, disable its skills in `pi config`
to avoid duplicate skill names. If migrating from the earlier manual integration,
move its `extensions/egm.ts`, `extensions/egm-subagent/`, and eight `agents/egm-*.md`
adapters to a backup directory outside resource discovery. Preserve unrelated
subagent extensions and agents. This package replaces those EGM files.

## Remove

To remove a checkout installation, run `pi remove "$PWD"` from its repository
root, then `/reload`. For the archive installation above, use
`pi remove ~/.pi/agent/local/pi-egm`. This does not require changing or removing
another subagent tool.

To remove a GitHub installation: `pi remove git:github.com/letitbevi/pi-egm`.

[Back to README](../README.md)
