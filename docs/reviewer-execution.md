# Reviewer execution

The root model uses `egm_review` with a reviewer name, explicit task, and output
directory. The selected model and thinking level carry over; conversation history
does not. Reviewers start with no discovered extensions, MCP, skills, prompt
templates, themes, or user/project instruction-file discovery. Only the bundled
filesystem guard extension loads. Built-in tools are disabled; its four tools are
`egm_read`, `egm_grep`, `egm_find`, and `egm_ls`. A guard startup failure cannot
fall back to unrestricted tools. Authentication uses Pi's normal configuration. Providers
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
or filesystem writes already made. On POSIX, termination targets the process
group, including search processes; on Windows, escalation uses `taskkill /T /F`.
Windows process-tree termination has not been live-tested.

## Filesystem restrictions

Start Pi in the project directory. Reviewer tools can access only that directory
and the bundled EGM resources. Outside paths, symlink escapes, hard links,
special files, and known sensitive paths are denied. Searches omit symlinks,
`node_modules`, `.git`, `.pi`, credential directories, `.env` variants,
`auth.json`, credential/secret files, and private-key file extensions. These
name-based exclusions cannot identify secrets stored under arbitrary names.

Each tool operates on a private snapshot, never by searching the live tree.
Snapshots use checked file descriptors and private file permissions, and are
removed by the supervisor even when a reviewer is terminated. Keep target,
context, and report files inside the project so later stages can read them.
Starting at the filesystem root or your home directory is rejected.

## Execution limits

- At most **3 reviewers** run concurrently per loaded extension instance.
  Further calls fail before spawning and can be retried after an active call finishes.
- Each child has a **10-minute deadline**, then a **5-second termination grace**.
- Task and retained report text are each limited to **1 MiB**. Combined child
  stdout/stderr is limited to **16 MiB**, with **2 MiB** per JSON event line.
- Each filesystem snapshot is limited to **32 MiB**, **4 MiB per file**, and
  **10,000 traversal operations**. Narrow the search path if a snapshot exceeds
  these limits; the tool reports an error rather than silently omitting files.

Timeout, cancellation, or output-limit failure preserves assistant text already
received, up to the report limit, even before the final message completes. The
tool result marks it failed or aborted and links the incomplete evidence.
When a limit is exceeded, later bytes are intentionally discarded. File saving
and cleanup follow child termination; the deadline is not an OS I/O timeout.

The parent follows EGM stages 5 through 9 sequentially. Only reviewers within
one stage may run concurrently. It coordinates directly rather than nesting an
EGM synthesizer. Reviewers cannot run tools that write files; the host saves their
returned text. Full workflow order and review quality remain model-driven.
Filesystem restrictions are enforced at the reviewer-tool boundary, not by an
operating-system sandbox. Pi itself still needs configuration, authentication,
and provider-network access. The parent agent retains its normal permissions;
these restrictions apply to reviewer children. They do not protect against
compromised Pi code, a malicious model provider, or a hostile same-user process.

[Back to README](../README.md)
