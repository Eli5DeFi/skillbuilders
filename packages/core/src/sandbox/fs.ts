import { createReadStream, type Stats } from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, join, normalize, relative, resolve } from "node:path";
import { createInterface } from "node:readline";

export class SandboxEscapeError extends Error {
  constructor(attempted: string) {
    super(`Path escape attempt: ${attempted}`);
    this.name = "SandboxEscapeError";
  }
}

/**
 * A sandboxed file-system view rooted at a given directory.
 * All read operations are validated to stay within the root.
 * Write operations are explicitly NOT provided — this is read-only.
 */
export class SandboxedFS {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  private safePath(userPath: string): string {
    const resolved = resolve(join(this.root, userPath));
    if (!resolved.startsWith(this.root + "/") && resolved !== this.root) {
      throw new SandboxEscapeError(userPath);
    }
    return resolved;
  }

  async readFile(filePath: string): Promise<string> {
    const safe = this.safePath(filePath);
    return readFile(safe, "utf8");
  }

  async readFileBuffer(filePath: string): Promise<Buffer> {
    const safe = this.safePath(filePath);
    return readFile(safe);
  }

  async stat(filePath: string): Promise<Stats> {
    const safe = this.safePath(filePath);
    return lstat(safe);
  }

  async listDir(dirPath: string): Promise<string[]> {
    const safe = this.safePath(dirPath);
    const entries = await readdir(safe, { withFileTypes: true });
    return entries.map((e) => (e.isDirectory() ? e.name + "/" : e.name));
  }

  async exists(filePath: string): Promise<boolean> {
    try {
      await this.stat(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Relative path from root — useful for constructing display paths.
   */
  relativePath(absolutePath: string): string {
    return relative(this.root, absolutePath);
  }

  basename(filePath: string): string {
    return basename(filePath);
  }

  /**
   * Stream a file line-by-line with a callback. Stops if callback returns false.
   */
  async streamLines(
    filePath: string,
    onLine: (line: string, lineNum: number) => boolean | void,
  ): Promise<void> {
    const safe = this.safePath(filePath);
    const rl = createInterface({ input: createReadStream(safe), crlfDelay: Infinity });
    let lineNum = 0;
    for await (const line of rl) {
      const cont = onLine(line, ++lineNum);
      if (cont === false) {
        rl.close();
        break;
      }
    }
  }
}
