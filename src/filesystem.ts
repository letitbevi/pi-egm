// Restrict reviewer tools to bounded private copies of permitted project files.
import { constants } from "node:fs";
import fs from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface FilePolicy { roots: string[] }
export interface Snapshot { directory: string; path: string; original: string }
const MAX_FILES = 10000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024;
const blocked = /^(?:\.git|\.pi|\.ssh|\.aws|\.azure|\.config|\.gnupg|\.npmrc|\.netrc|\.env(?:\..*)?|node_modules|auth\.json|credentials(?:\..*)?|secrets?(?:\..*)?|id_rsa|id_ed25519)$/i;

/** Canonicalize trusted roots, rejecting a home-directory or whole-filesystem project. */
export async function createFilePolicy(project: string, bundle: string): Promise<FilePolicy> {
  const root = await fs.realpath(project);
  if (root === resolve(root, "..") || root === await fs.realpath(homedir())) {
    throw new Error("Run EGM from a project directory, not your home or filesystem root");
  }
  return { roots: [root, await fs.realpath(bundle)].sort((a, b) => b.length - a.length) };
}

/** Copy only permitted regular files; built-in tools never traverse the live project. */
export async function snapshotPath(input: string, cwd: string, policy: FilePolicy, signal?: AbortSignal, scratchRoot = tmpdir()): Promise<Snapshot> {
  const original = await permittedPath(input, cwd, policy);
  const directory = await fs.mkdtemp(join(scratchRoot, "pi-egm-files-"));
  const path = join(directory, basename(original));
  let files = 0;
  let bytes = 0;
  async function copy(source: string, target: string): Promise<void> {
    signal?.throwIfAborted();
    await permittedPath(source, cwd, policy);
    const stat = await fs.lstat(source);
    if (++files > MAX_FILES) throw new Error("Reviewer file limit exceeded; narrow the search path");
    if (stat.isDirectory()) {
      await fs.mkdir(target, { mode: 0o700 });
      for await (const entry of await fs.opendir(source)) {
        if (++files > MAX_FILES) throw new Error("Reviewer file limit exceeded; narrow the search path");
        if (blocked.test(entry.name) || /\.(?:pem|key|p12|pfx)$/i.test(entry.name) || entry.isSymbolicLink()) continue;
        if (entry.isFile() || entry.isDirectory()) await copy(join(source, entry.name), join(target, entry.name));
      }
      return;
    }
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("Reviewer access denied: not a regular single-link file");
    if (stat.size > MAX_FILE_BYTES || bytes + stat.size > MAX_SNAPSHOT_BYTES) {
      throw new Error("Reviewer file-size limit exceeded; narrow the search path");
    }
    const handle = await fs.open(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const opened = await handle.stat();
      // Opening must still identify the inspected inode, even if an ancestor changed concurrently.
      if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.nlink !== 1) {
        throw new Error("Reviewer access denied: file changed during access");
      }
      await permittedPath(source, cwd, policy);
      const buffer = Buffer.alloc(Math.min(stat.size, MAX_FILE_BYTES, MAX_SNAPSHOT_BYTES - bytes) + 1);
      let length = 0;
      while (length < buffer.length) {
        signal?.throwIfAborted();
        const read = await handle.read(buffer, length, buffer.length - length, length);
        if (read.bytesRead === 0) break;
        length += read.bytesRead;
      }
      if (length === buffer.length) throw new Error("Reviewer file-size limit exceeded or file grew during access");
      bytes += length;
      await fs.writeFile(target, buffer.subarray(0, length), { mode: 0o600, flag: "wx" });
    } finally { await handle.close(); }
  }
  try {
    await copy(original, path);
    return { directory, path, original };
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true });
    throw error;
  }
}

async function permittedPath(input: string, cwd: string, policy: FilePolicy): Promise<string> {
  const path = await fs.realpath(resolve(cwd, input));
  const root = policy.roots.find(root => {
    const suffix = relative(root, path);
    return suffix === "" || (!suffix.startsWith(`..${sep}`) && suffix !== ".." && !isAbsolute(suffix));
  });
  if (!root) throw new Error("Reviewer access denied: outside permitted roots");
  const suffix = relative(root, path);
  for (const component of suffix.split(sep)) {
    if (blocked.test(component) || /\.(?:pem|key|p12|pfx)$/i.test(component)) throw new Error("Reviewer access denied: sensitive path");
  }
  let ancestor = root;
  for (const component of suffix.split(sep).filter(Boolean)) {
    ancestor = join(ancestor, component);
    if ((await fs.lstat(ancestor)).isSymbolicLink()) throw new Error("Reviewer access denied: symbolic link");
  }
  if (await fs.realpath(path) !== path) throw new Error("Reviewer access denied: path changed during access");
  return path;
}
