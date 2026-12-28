import { describe, expect, it } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Node and Bun strip the operator scripts' types, so only `bun run typecheck` sees a wrong import
// or a changed signature before the script runs against production.

const root = fileURLToPath(new URL("../../../", import.meta.url));
const scriptsDir = join(root, "scripts");
const typecheck: string = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts.typecheck;

/** The configs in scripts/ that `bun run typecheck` runs. */
const configs = [...typecheck.matchAll(/\btsc --noEmit -p (\S+)/g)]
  .map((match) => join(root, String(match[1])))
  .map((path) => (statSync(path).isDirectory() ? join(path, "tsconfig.json") : path))
  .filter((path) => dirname(path) === scriptsDir);

function parse(config: string): ts.ParsedCommandLine {
  const { config: json, error } = ts.readConfigFile(config, ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
  return ts.parseJsonConfigFileContent(json, ts.sys, dirname(config), undefined, config);
}

/**
 * The error codes of an in-memory script under a config's options. It leaves the config's own files
 * out: they need worker-configuration.d.ts, which is generated and absent where the unit tests run.
 */
function errorsIn(config: string, source: string): number[] {
  const { options } = parse(config);
  const file = join(scriptsDir, "fixture.ts");
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (path) => path === file || fileExists(path);
  host.readFile = (path) => (path === file ? source : readFile(path));
  host.getSourceFile = (path, ...rest) =>
    path === file ? ts.createSourceFile(path, source, ts.ScriptTarget.ESNext) : getSourceFile(path, ...rest);
  return ts.getPreEmitDiagnostics(ts.createProgram([file], options, host)).map((diagnostic) => diagnostic.code);
}

const importing = (name: string) =>
  `import type { ${name} } from "../packages/gateway-contract/src/index.ts";\nexport type Fixture = ${name};\n`;

it("bun run typecheck covers every script", () => {
  const scripts = readdirSync(scriptsDir, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts"))
    .map((path) => join(scriptsDir, path));
  const covered = configs.flatMap((config) => parse(config).fileNames).filter((path) => path.startsWith(`${scriptsDir}/`));
  expect(covered.sort()).toEqual(scripts.sort());
});

describe.each(configs.map((config) => [config.slice(root.length), config]))("%s", (_name, config) => {
  it("refuses a script that imports a name its module does not export", () => {
    // TS2724: no exported member named 'GatewayRPC'. Did you mean 'GatewayApi'?
    expect(errorsIn(config, importing("GatewayRPC"))).toEqual([2724]);
  }, 60_000);

  it("accepts a script that imports a name its module exports", () => {
    expect(errorsIn(config, importing("GatewayApi"))).toEqual([]);
  }, 60_000);
});
