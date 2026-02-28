import * as yaml from "js-yaml";
import { createHash } from "node:crypto";
import type { ParsedSkill, SkillSection } from "../schema/skill.js";
import { ParsedSkillSchema, SkillFrontmatterSchema } from "../schema/skill.js";

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;
const HEADING_REGEX = /^#{1,3}\s+(.+)$/;
const RULE_REGEX = /^[-*]\s+(.+)$/;

export class SkillParseError extends Error {
  constructor(
    message: string,
    public readonly field?: string,
  ) {
    super(message);
    this.name = "SkillParseError";
  }
}

/**
 * Parse a raw .skill.md string into a validated ParsedSkill.
 * Throws SkillParseError on any structural or schema violation.
 */
export function parseSkill(rawContent: string): ParsedSkill {
  const match = FRONTMATTER_REGEX.exec(rawContent.trimStart());
  if (!match) {
    throw new SkillParseError("Missing or malformed YAML frontmatter block");
  }

  const frontmatterRaw = match[1] ?? "";
  const rawBody = match[2] ?? "";

  // Parse YAML with maximum safety options — no aliases, strict mode
  let frontmatterUnknown: unknown;
  try {
    frontmatterUnknown = yaml.load(frontmatterRaw, {
      schema: yaml.JSON_SCHEMA, // no custom types
      json: true,
    });
  } catch (err) {
    throw new SkillParseError(`YAML parse error: ${String(err)}`);
  }

  // Validate against strict Zod schema
  const fmResult = SkillFrontmatterSchema.safeParse(frontmatterUnknown);
  if (!fmResult.success) {
    const first = fmResult.error.errors[0];
    throw new SkillParseError(
      `Frontmatter validation: ${first?.message ?? "unknown"}`,
      first?.path.join("."),
    );
  }

  // Parse body into sections
  const sections = parseSections(rawBody);
  if (sections.length === 0) {
    throw new SkillParseError("Skill body must have at least one section with rules");
  }

  const result = ParsedSkillSchema.safeParse({
    frontmatter: fmResult.data,
    sections,
    rawBody: rawBody.trim(),
  });

  if (!result.success) {
    throw new SkillParseError(`Skill schema invalid: ${result.error.message}`);
  }

  return result.data;
}

function parseSections(body: string): SkillSection[] {
  const sections: SkillSection[] = [];
  let currentHeading: string | null = null;
  const currentRules: string[] = [];

  const lines = body.split(/\r?\n/);

  for (const line of lines) {
    const headingMatch = HEADING_REGEX.exec(line);
    if (headingMatch?.[1]) {
      if (currentHeading !== null && currentRules.length > 0) {
        sections.push({ heading: currentHeading, rules: [...currentRules] });
        currentRules.length = 0;
      }
      currentHeading = headingMatch[1].trim();
      continue;
    }

    const ruleMatch = RULE_REGEX.exec(line.trim());
    if (ruleMatch?.[1] && currentHeading !== null) {
      currentRules.push(ruleMatch[1].trim());
    }
  }

  if (currentHeading !== null && currentRules.length > 0) {
    sections.push({ heading: currentHeading, rules: [...currentRules] });
  }

  return sections;
}

/**
 * Compute sha256 content hash over the raw markdown string.
 */
export function computeContentHash(rawContent: string): string {
  return "sha256:" + createHash("sha256").update(rawContent, "utf8").digest("hex");
}

/**
 * Serialize a ParsedSkill back to .skill.md format.
 */
export function serializeSkill(skill: ParsedSkill): string {
  const fm = skill.frontmatter;
  const frontmatterYaml = yaml.dump(
    {
      id: fm.id,
      title: fm.title,
      description: fm.description,
      version: fm.version,
      domain: fm.domain,
      tags: fm.tags,
      author: fm.author,
      authorId: fm.authorId,
      license: fm.license,
      contentHash: fm.contentHash,
      visibility: fm.visibility,
      agentCompatibility: fm.agentCompatibility,
      minContextTokens: fm.minContextTokens,
      createdAt: fm.createdAt,
      updatedAt: fm.updatedAt,
    },
    { lineWidth: 120, quotingType: '"' },
  );

  const body = skill.sections
    .map((s) => `## ${s.heading}\n\n${s.rules.map((r) => `- ${r}`).join("\n")}`)
    .join("\n\n");

  return `---\n${frontmatterYaml}---\n\n${body}\n`;
}
