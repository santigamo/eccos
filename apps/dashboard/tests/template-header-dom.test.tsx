import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

/** Uploading a media header's sample on the authoring page: what is typed meanwhile, and what is submitted. */

GlobalRegistrator.register();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  useBlocker: () => ({ status: "idle" }),
  useNavigate: () => () => {},
  useRouter: () => ({ invalidate: async () => {} }),
  Link: (props: { to: string; children: React.ReactNode }) => <a href={props.to}>{props.children}</a>,
}));

const gateway = { ...(await import("../src/server/gateway")) };
let fakesActive = true;
type Uploaded = Awaited<ReturnType<typeof gateway.uploadTemplateSample>>;
let answer: (result: Uploaded) => void = () => {};
let uploads: FormData[] = [];
const edits: unknown[] = [];
let editAnswer: Awaited<ReturnType<typeof gateway.editTemplate>> = { ok: true, data: { ok: true } };
mock.module("../src/server/gateway", () => ({
  ...gateway,
  uploadTemplateSample: (input: { data: FormData }) => {
    if (!fakesActive) return gateway.uploadTemplateSample(input);
    uploads.push(input.data);
    return new Promise<Uploaded>((resolve) => {
      answer = resolve;
    });
  },
  editTemplate: (input: { data: never }) => {
    if (!fakesActive) return gateway.editTemplate(input);
    edits.push(input.data);
    return Promise.resolve(editAnswer);
  },
}));

const { act, useState } = await import("react");
const { createRoot } = await import("react-dom/client");
const { TemplateEditor } = await import("../src/components/templates/template-editor");
const { LocaleProvider } = await import("../src/i18n/context");

afterAll(async () => {
  fakesActive = false;
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  await GlobalRegistrator.unregister();
});

const row = {
  id: "77",
  name: "promo",
  language: "es",
  status: "APPROVED",
  category: "MARKETING",
  components: [
    { type: "HEADER", format: "IMAGE", example: { header_handle: ["https://cdn.test/a.jpg"] } },
    { type: "BODY", text: "Feliz Navidad" },
  ],
};

async function open(locale: "en" | "es" = "en") {
  uploads = [];
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <LocaleProvider initial={locale}>
        <TemplateEditor mode="edit" wabaId="W" businessName="Biz" phones={[]} rows={[row]} name="promo" language="es" onLanguage={() => {}} />
      </LocaleProvider>,
    ),
  );
  const button = (label: string) => [...host.querySelectorAll("button")].find((node) => node.textContent?.includes(label));
  const pick = async (file: File) => {
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [file], configurable: true });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  return { host, button, pick, close: () => act(() => root.unmount()) };
}

test("the upload blocks the submit, keeps what is typed meanwhile, and is what the edit sends", async () => {
  const { host, button, pick, close } = await open();
  expect(host.textContent).toContain("The sample Meta already has");

  await pick(new File(["png"], "navidad.png", { type: "image/png" }));
  expect(uploads[0]?.get("format")).toBe("image");
  expect(button("Submit")?.disabled).toBe(true);

  const body = host.querySelector("#template-body") as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(body, "Felices fiestas");
    body.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => answer({ ok: true, data: { ok: true, handle: "4::aW" } }));
  expect(host.textContent).toContain("navidad.png");
  expect(host.querySelector("figure img")?.getAttribute("src")).toMatch(/^blob:/);

  await act(async () => button("Submit")?.click());
  expect(edits).toEqual([
    { wabaId: "W", name: "promo", language: "es", templateId: "77", header: { format: "image", handle: "4::aW" }, bodyText: "Felices fiestas" },
  ]);
  close();
});

test("a file that is not taken keeps the sample there was, and says why", async () => {
  const { host, pick, close } = await open();
  await pick(new File(["gif"], "a.gif", { type: "image/gif" }));
  expect(uploads).toHaveLength(0);
  expect(host.textContent).toContain("The header takes JPG, PNG.");

  for (const [result, message] of [
    [{ ok: true, data: { ok: false, detail: "Unsupported file" } }, "Meta did not accept the file. Unsupported file"],
    [{ ok: true, data: { ok: false, detail: null } }, "The file was not uploaded. Try again."],
    [{ ok: false, kind: "unreachable", error: "Internal error in Durable Object storage" }, "The file was not uploaded. Try again."],
  ] as [Uploaded, string][]) {
    await pick(new File(["png"], "a.png", { type: "image/png" }));
    expect(host.textContent).toContain("The header file is still uploading.");
    await act(async () => answer(result));
    expect(host.textContent).toContain(message);
    expect(host.textContent).toContain("The sample Meta already has");
    expect(host.textContent).toContain("No unsent changes.");
  }
  close();
});

test("a refused edit reads in the console's language", async () => {
  editAnswer = { ok: true, data: { ok: false, code: "sample_unavailable", detail: null } };
  const { host, button, close } = await open("es");
  const body = host.querySelector("#template-body") as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(body, "Felices fiestas");
    body.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => button("Enviar Español")?.click());
  expect(host.textContent).toContain("Vuelve a subir el archivo del encabezado");
  close();
});

test("a language added from one that is not the first copies that one's header", async () => {
  const plain = { ...row, id: "76", language: "en_US", components: [{ type: "BODY", text: "Merry Christmas" }] };
  function Page() {
    const [language, setLanguage] = useState("es");
    return (
      <TemplateEditor mode="edit" add wabaId="W" businessName="Biz" phones={[]} rows={[plain, row]} name="promo" language={language} onLanguage={setLanguage} />
    );
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<LocaleProvider initial="en"><Page /></LocaleProvider>));
  expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain("en_GB");
  expect(host.textContent).toContain("The sample Meta already has");
  act(() => root.unmount());
});
