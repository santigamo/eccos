import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });
// React DOM reads the DOM when it loads, so it is imported after the DOM exists.
GlobalRegistrator.register({ url: "http://localhost:3000/" });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterAll(async () => {
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { renderToStaticMarkup } = await import("react-dom/server");

const { useAddressedRow } = await import("../src/lib/addressed-row");
const { RowAbsent } = await import("../src/components/logs/sheet-parts");
const { useSearchedRows } = await import("../src/lib/searched-rows");
type Result<T> = import("../src/server/gateway").Result<T>;

type Row = { id: number; note: string };

/** Renders the hook and reports each answer it gives, with the ids it asked the gateway for. */
async function harness(read: (id: number) => Promise<Result<Row[]>>) {
  const answers: unknown[] = [];
  const asked: number[] = [];
  function Probe({ id, rows }: { id?: number; rows: Row[] }) {
    answers.push(
      useAddressedRow(id, rows, (wanted) => {
        asked.push(wanted);
        return read(wanted);
      }),
    );
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const show = (id: number | undefined, rows: Row[]) => act(async () => root.render(<Probe id={id} rows={rows} />));
  return { answers, asked, show, done: () => act(async () => root.unmount()) };
}

const page = [{ id: 9, note: "on the page" }];

describe("a sheet opened by its URL", () => {
  test("a row on the page opens with no read", async () => {
    const h = await harness(async () => ({ ok: true, data: [] }));
    await h.show(9, page);
    expect(h.asked).toEqual([]);
    expect(h.answers.at(-1)).toEqual({ ok: true, data: page[0] });
    await h.done();
  });

  test("an older row is read on its own, and read again when the page reloads", async () => {
    const h = await harness(async (id) => ({ ok: true, data: [{ id, note: "older" }] }));
    await h.show(3, page);
    expect(h.answers[0]).toBeUndefined();
    expect(h.answers.at(-1)).toEqual({ ok: true, data: { id: 3, note: "older" } });
    await h.show(3, [...page]);
    expect(h.asked).toEqual([3, 3]);
    await h.done();
  });

  test("a row the account no longer has is missing, not some neighbour; a failed read says why", async () => {
    const neighbour = await harness(async () => ({ ok: true, data: [{ id: 2, note: "the next one down" }] }));
    await neighbour.show(3, page);
    expect(neighbour.answers.at(-1)).toEqual({ ok: true, data: null });
    await neighbour.done();

    const down = await harness(async () => {
      throw new Error("gateway down");
    });
    await down.show(3, page);
    expect(down.answers.at(-1)).toMatchObject({ ok: false, kind: "unreachable" });
    await down.done();
  });

  test("the sheet says it is loading, that the row is not stored, or why it could not be read", () => {
    expect(renderToStaticMarkup(<RowAbsent addressed={undefined} missing="gone" />)).toContain('aria-busy="true"');
    const missing = renderToStaticMarkup(<RowAbsent addressed={{ ok: true, data: null }} missing="This message is not stored." />);
    expect(missing).toContain("NOT FOUND");
    expect(missing).toContain("This message is not stored.");
    const failed = renderToStaticMarkup(
      <RowAbsent addressed={{ ok: false, kind: "forbidden", error: "x", reason: "no-organization" }} missing="gone" />,
    );
    expect(failed).not.toContain("NOT FOUND");
  });
});

describe("a log narrowed by its number search", () => {
  test("is read by the page, again when its filters or the page's data change, and keeps the last rows while it loads", async () => {
    const asked: string[] = [];
    const answers: { result?: unknown; loading: boolean }[] = [];
    function Probe({ to, filters, refreshed }: { to?: string; filters: string; refreshed: unknown }) {
      answers.push(
        useSearchedRows(to, filters, refreshed, async (needle) => {
          asked.push(`${needle}:${filters}`);
          return { ok: true, data: [{ id: asked.length, note: needle }] };
        }),
      );
      return null;
    }
    const root = createRoot(document.createElement("div"));
    const show = (to: string | undefined, filters: string, refreshed: unknown) =>
      act(async () => root.render(<Probe to={to} filters={filters} refreshed={refreshed} />));
    const page = {};

    await show(undefined, "all", page);
    expect(asked).toEqual([]);
    expect(answers.at(-1)).toEqual({ loading: false });

    await show("346", "all", page);
    expect(answers.at(-1)).toEqual({ result: { ok: true, data: [{ id: 1, note: "346" }] }, loading: false });

    // Another filter: the last rows stay, marked loading, until the new read lands.
    await act(async () => root.render(<Probe to="346" filters="failed" refreshed={page} />));
    expect(answers.some((answer) => answer.loading && (answer.result as { data: unknown[] })?.data.length === 1)).toBe(true);
    expect(asked).toEqual(["346:all", "346:failed"]);

    // Refresh and Live reload the page's data, and the search with it.
    await show("346", "failed", {});
    expect(asked).toEqual(["346:all", "346:failed", "346:failed"]);

    // A cleared search is forgotten: the next one loads from nothing, never from old rows.
    await show(undefined, "failed", page);
    const from = answers.length;
    await show("999", "failed", page);
    const next = answers.slice(from);
    expect(next[0]).toEqual({ result: undefined, loading: true });
    expect(next.every((answer) => !JSON.stringify(answer).includes('"note":"346"'))).toBe(true);
    await act(async () => root.unmount());
  });

  test("a failed search never stands in for the next query", async () => {
    let fail = true;
    const answers: { result?: unknown; loading: boolean }[] = [];
    function Probe({ to }: { to: string }) {
      answers.push(
        useSearchedRows(to, "all", null, async () => {
          if (fail) throw new Error("gateway down");
          return { ok: true, data: [] };
        }),
      );
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Probe to="346" />));
    expect(answers.at(-1)?.result).toMatchObject({ ok: false });
    fail = false;
    await act(async () => root.render(<Probe to="999" />));
    expect(answers.some((answer) => answer.loading && answer.result === undefined)).toBe(true);
    expect(answers.at(-1)).toEqual({ result: { ok: true, data: [] }, loading: false });
    await act(async () => root.unmount());
  });
});
