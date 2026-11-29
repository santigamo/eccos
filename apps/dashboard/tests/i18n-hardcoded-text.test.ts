import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { ALLOWED, MIGRATED } from "./i18n-allowlist";

/**
 * No hard-coded user-facing text in a migrated area: JSX text, string literals
 * rendered as JSX children (through `?:`, `&&`, `||`, `??` and template
 * literals), and string literals in the props a reader sees or hears.
 */

const ROOT = join(import.meta.dir, "..");
const USER_PROPS = new Set(["title", "kicker", "label", "placeholder", "alt", "tooltip", "description", "aria-label", "aria-description", "aria-valuetext"]);
const hasWords = (text: string) => /\p{L}/u.test(text);

function files(path: string): string[] {
  const full = join(ROOT, path);
  if (!statSync(full).isDirectory()) return [full];
  return readdirSync(full, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => join(full, name));
}

/** The literal text an expression renders, without entering calls or property reads. */
function literals(node: ts.Node, out: string[]): string[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text);
  else if (ts.isTemplateExpression(node)) out.push(node.head.text, ...node.templateSpans.map((span) => span.literal.text));
  else if (ts.isParenthesizedExpression(node)) literals(node.expression, out);
  else if (ts.isConditionalExpression(node)) {
    literals(node.whenTrue, out);
    literals(node.whenFalse, out);
  } else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) {
    literals(node.left, out);
    literals(node.right, out);
  }
  return out;
}

function hardCoded(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) found.push(node.text);
    else if (ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      literals(node.expression, found);
    } else if (ts.isJsxAttribute(node) && USER_PROPS.has(node.name.getText(source)) && node.initializer) {
      const value = node.initializer;
      if (ts.isStringLiteral(value)) found.push(value.text);
      else if (ts.isJsxExpression(value) && value.expression) literals(value.expression, found);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.map((text) => text.replace(/\s+/g, " ").trim()).filter(hasWords);
}

describe("migrated areas carry no hard-coded user-facing text", () => {
  test.each(MIGRATED)("%s", (path) => {
    const offenders = files(path).flatMap((file) => {
      const name = relative(ROOT, file);
      return hardCoded(file)
        .filter((text) => !ALLOWED.some((allowed) => allowed.file === name && allowed.text === text))
        .map((text) => `${name}: "${text}"`);
    });
    expect(offenders).toEqual([]);
  });

  test("every allowlist entry still matches something", () => {
    const unused = ALLOWED.filter((allowed) => !hardCoded(join(ROOT, allowed.file)).includes(allowed.text));
    expect(unused).toEqual([]);
  });
});
