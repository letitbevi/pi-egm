# pi-egm

Elephant-Goldfish Model design reviews for Pi, with eight skills and fresh,
read-only reviewers. Uses `egm_review` alongside any existing `subagent` tool.

## Install

Requires Pi 1.5.2+ and Node.js 22.19.0+.

```sh
pi install npm:pi-egm
```

In Pi, run `/reload` or start a new session. Keep only one pi-egm installation;
see [alternative installs and migration](https://github.com/letitbevi/pi-egm/blob/main/docs/installation.md).

## Choose a skill

Run these commands in Pi. Each skill can be used independently.
Based on the upstream [skill guide](https://github.com/google/elephant-goldfish-model#choose-a-skill).

| Command | Use it to | Example |
| --- | --- | --- |
| `/skill:egm-brainstorm` | Explore requirements and trade-offs; produce a concept brief. | `/skill:egm-brainstorm Add webhook delivery` |
| `/skill:egm-draft` | Turn a brief or notes into a design document. | `/skill:egm-draft concepts_brief.md` |
| `/skill:egm-review` | Run a full five-stage design review. | `/skill:egm-review docs/design.md` |
| `/skill:egm-resolve` | Assess findings and agree on changes. | `/skill:egm-resolve Address critic_report.md for docs/design.md` |
| `/skill:egm-lite` | Handle small features, fixes, refactors, or spec revisions. | `/skill:egm-lite Fix duplicate webhook delivery` |
| `/skill:egm-review-loop` | Run a focused review with selected reviewers and standards. | `/skill:egm-review-loop Review docs/design.md for clarity` |
| `/skill:egm-bootstrap` | Create or refresh directory README files for existing code. | `/skill:egm-bootstrap src/` |
| `/skill:egm-drift-report` | Compare documentation with the implementation. | `/skill:egm-drift-report docs/designs/` |

Replace example paths with your own. These are interactive starting requests;
skills ask for missing inputs, such as review scope, reviewers, or standards.

## First review

Start Pi in your project directory with a configured model, then run:

```text
/skill:egm-review docs/design.md
```

For a predictable report location, include it in the request:

```text
/skill:egm-review docs/design.md. Save reports under reports/egm/ and raw reviewer reports under reports/egm/raw/. Do not edit the design until I approve changes.
```

## Inspect reports

Pi returns each report's path. Raw reports are saved as:

```text
<outputDir>/<reviewer>-<suffix>/report.md
```

The workflow chooses `outputDir`; there is no fixed default. With the request
above, inspect the reports from your project directory:

```sh
find reports/egm -name '*.md' -type f
less reports/egm/comprehension_report.md
```

Read the stage reports and linked raw findings before approving edits.
Failed or interrupted reviews retain available partial text and are not approval.

## Update or remove

```sh
pi update npm:pi-egm
pi remove npm:pi-egm
```

Run `/reload` after either command.

## Security

Reviewer tools restrict reads to the project and bundled EGM resources, block
known sensitive paths and path escapes, and enforce time, output, and concurrency
limits. This is tool-level confinement, not an OS sandbox. Your configured model
provider receives review material; the parent Pi agent keeps its normal permissions.
See [execution, limits, and report preservation](https://github.com/letitbevi/pi-egm/blob/main/docs/reviewer-execution.md).

## More

- [Development and bundled upstream sources](https://github.com/letitbevi/pi-egm/blob/main/docs/development.md)
- [Licenses and third-party notices](https://github.com/letitbevi/pi-egm/blob/main/THIRD_PARTY_NOTICES.md)

Not an official Google or Pi integration.
