import { describe, expect, mock, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { renderToStaticMarkup } from "react-dom/server";
import type { GatewayStatus, InboundRow, OutboundRow } from "../src/server/gateway";

/**
 * The Status page's health lines, the logs and their sheets, and the shared
 * failure copy, in Spanish (the other locales are held to English's shape by
 * i18n-catalogs.test.ts).
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const routerModule = await import("@tanstack/react-router");
mock.module("@tanstack/react-router", () => ({
  ...routerModule,
  Link: (props: { to: string; children: React.ReactNode; className?: string }) => (
    <a href={props.to} className={props.className}>
      {props.children}
    </a>
  ),
}));

const { LocaleProvider } = await import("../src/i18n/context");
const { MessageDetail } = await import("../src/components/logs/message-sheet");
const { EventDetail } = await import("../src/components/logs/event-sheet");
const { HeldNotice } = await import("../src/components/logs/held-notice");
const { LogPager } = await import("../src/components/logs/log-pager");
const { RetryFailedFields, NoticeBody } = await import("../src/components/logs/retry-failed-sheet");
const { StatusTag, StatusCounts, statusWord } = await import("../src/ui");
const { healthReading } = await import("../src/lib/health");
const { failureCopy, metaErrorCopy, outboundErrorReading, tokenConnectFailureCopy } = await import("../src/lib/failure");
const { batchEventSummary } = await import("../src/lib/forwarding");
const { eventCountEntries } = await import("../src/lib/logs");
const { errors } = await import("../src/messages/errors");
const { logs } = await import("../src/messages/logs");
const { status: statusMessages } = await import("../src/messages/status");
const { RecentUndelivered } = await import("../src/routes/index");

const es = <T,>(node: T) => <LocaleProvider initial="es">{node as never}</LocaleProvider>;

const message: OutboundRow = {
  id: 1042,
  transport_message_id: "wamid.X",
  recipient: "34600000000",
  phone_number_id: "PNID1",
  request: JSON.stringify({
    to: "34600000000",
    type: "template",
    template: {
      name: "cita_encontrada",
      language: { code: "es" },
      components: [
        { type: "header", parameters: [{ type: "text", text: "Hola" }] },
        { type: "button", sub_type: "url", index: 0, parameters: [{ type: "text", text: "abc" }] },
      ],
    },
  }),
  status: "sent",
  error: null,
  created_at: 1_700_000_000_000,
  trail: [{ type: "failed", at: 1_700_000_001_000, errorCode: "131047", deliveryStatus: "delivered", deliveryAttempts: 1 }],
};

const event: InboundRow = {
  id: 7,
  type: "delivered",
  payload: JSON.stringify({ type: "delivered", at: 1_700_000_000_000 }),
  received_at: 1_700_000_000_500,
  phone_number_id: "PNID1",
  transport_message_id: "wamid.X",
  message_id: null,
  delivery_id: 3,
  delivery_status: "failed",
  delivery_attempts: 6,
  delivery_finished_at: 1_700_000_100_000,
  delivery_last_error: "HTTP 500",
  delivery_event_count: 2,
  outbound_id: null,
  outbound_request: null,
} as InboundRow;

const ENGLISH = [
  "Facts",
  "What was sent",
  "Trail",
  "Meta message id",
  "Outside the 24-hour window",
  "Open Templates",
  "Forwarding",
  "Last error",
  "Attempts",
  "What arrived",
  "Retry batch",
];

describe("the log sheets in Spanish", () => {
  test("the message sheet says its sections, slots and Meta's code in Spanish", () => {
    const html = renderToStaticMarkup(es(<MessageDetail row={message} hasForwardingTarget={true} />));
    expect(html).toContain("Datos");
    expect(html).toContain("Qué se envió");
    expect(html).toContain("Seguimiento");
    expect(html).toContain("Cabecera {{1}}");
    expect(html).toContain("Botón 1 URL");
    expect(html).toContain("Fuera de la ventana de 24 horas");
    expect(html).toContain(">Abrir Plantillas<");
    for (const word of ENGLISH) expect(html).not.toContain(word);
    // Evidence stays as it is: the wamid; the time reads in Spanish, never ISO.
    expect(html).toContain("wamid.X");
    expect(html).not.toContain("UTC");
  });

  test("the event sheet words the forward hop and the batch's moment", () => {
    const html = renderToStaticMarkup(es(<EventDetail row={event} hasForwardingTarget={true} onRetry={() => {}} />));
    expect(html).toContain("Reenvío");
    expect(html).toContain("Intentos");
    expect(html).toContain("6 de 6");
    expect(html).toContain("Terminó");
    expect(html).toContain("Reintentar");
    expect(html).toContain("fallido");
    expect(html).toContain("1 evento más");
    for (const word of ENGLISH) expect(html).not.toContain(word);
  });

  test("the held notice and the pager speak Spanish", () => {
    const held = renderToStaticMarkup(es(<HeldNotice pending={2} hasForwardingTarget={false} retentionDays={30} />));
    expect(held).toContain("2 eventos esperan un destino de reenvío.");
    expect(held).toContain("30 días después de llegar");
    expect(held).toContain("Configurar un destino de reenvío");
    const pager = renderToStaticMarkup(es(<LogPager cursor={5} trail={undefined} nextCursor={3} />));
    expect(pager).toContain("Siguiente →");
    expect(pager).toContain('aria-label="Paginación"');
  });

  test("the Retry failed form and its result", () => {
    const html = renderToStaticMarkup(
      es(
        <RetryFailedFields
          from="2026-11-01T10:00"
          to="2026-11-08T10:00"
          onFromChange={() => {}}
          onToChange={() => {}}
          submitting={false}
          notice={null}
          onSubmit={() => {}}
        />,
      ),
    );
    expect(html).toContain("Reintentar reenvíos fallidos");
    expect(html).toContain("x-idempotency-key");
    expect(html).toMatch(/ a \d{1,2} nov 2026, \d{2}:\d{2}:59/);
    expect(renderToStaticMarkup(es(<NoticeBody notice={{ ok: true, requeued: 3, skippedRedacted: 1 }} />))).toContain(
      "3 reenvíos puestos en cola de nuevo",
    );
  });
});

describe("status words and counts", () => {
  test("a status tag words its token, keeps its tone, and counts keep their ratio", () => {
    expect(renderToStaticMarkup(es(<StatusTag status="failed" />))).toContain(">fallido<");
    expect(renderToStaticMarkup(es(<StatusTag status="failed" />))).toContain("destructive");
    expect(renderToStaticMarkup(es(<StatusTag status="retrying 2/6" />))).toContain(">reintentando 2/6<");
    expect(renderToStaticMarkup(es(<StatusTag status="Aprobada (ya traducida)" />))).toContain(">Aprobada (ya traducida)<");
    expect(renderToStaticMarkup(<StatusTag status="APPROVED" />)).toContain(">APPROVED<");
    expect(statusWord(statusMessages.es.words, "constructor")).toBe("constructor");
  });

  test("an empty count row names its noun in Spanish", () => {
    const html = renderToStaticMarkup(es(<StatusCounts label="messages" counts={{}} target="messages" />));
    expect(html).toContain("Aún no hay mensajes registrados.");
  });

  test("the last day's undelivered sends read in Spanish, with reasons in words and a line per number", () => {
    const recent = {
      sends: 180,
      undelivered: 41,
      byCode: { "131026": 38, "131049": 3 },
      byPhone: { PN1: { sends: 120, undelivered: 38 }, PN2: { sends: 60, undelivered: 3 } },
    };
    const phones = [
      { phoneNumberId: "PN1", displayPhoneNumber: "+34 911 22 33 44" },
      { phoneNumberId: "PN2", displayPhoneNumber: "+34 911 55 66 77" },
    ];
    const html = renderToStaticMarkup(es(<RecentUndelivered recent={recent} selectedWabaId="W" phones={phones} />));
    expect(html).toContain("No entregados · 24 h");
    expect(html).toContain("de 180 envíos");
    expect(html).toContain(">El destinatario no puede recibir mensajes<");
    expect(html).toContain(">38 de 120<");
    expect(html).not.toContain("131026");
    // The value link's name carries the caption, which is hidden from assistive tech.
    expect(statusMessages.es.page.undelivered.aria(41, 180)).toBe("Sin entregar en las últimas 24 horas: 41 de 180 envíos");
    expect(statusMessages.es.page.undelivered.aria(1, 1)).toBe("Sin entregar en las últimas 24 horas: 1 de 1 envío");
    // Largest first.
    expect(html.indexOf("El destinatario no puede recibir mensajes")).toBeLessThan(html.indexOf("Mensaje no entregado por Meta"));

    const single = { ...recent, byPhone: { PN1: { sends: 180, undelivered: 41 } } };
    expect(renderToStaticMarkup(es(<RecentUndelivered recent={single} selectedWabaId="W" phones={phones} />))).not.toContain(
      "+34 911 22 33 44",
    );
  });

  test("an unknown code is another reason, every line that sent is named, and a quiet day is not red", () => {
    const recent = {
      sends: 10,
      undelivered: 2,
      byCode: { "999999": 1, "": 1 },
      byPhone: { PN1: { sends: 6, undelivered: 1 }, PN_GONE: { sends: 3, undelivered: 1 }, "": { sends: 1, undelivered: 0 } },
    };
    const phones = [{ phoneNumberId: "PN1", displayPhoneNumber: "" }];
    const html = renderToStaticMarkup(es(<RecentUndelivered recent={recent} selectedWabaId="W" phones={phones} />));
    expect(html).toContain(">Otro motivo<");
    expect(html).toMatch(/>Otro motivo<\/span><span[^>]*>2<\/span>/);
    expect(html).toContain('aria-label="No entregados, por número"');
    expect(html).not.toContain("No se ha podido enviar el mensaje");
    expect(html).toContain(">PN1<");
    expect(html).toContain(">PN_GONE<");
    expect(html).toContain(">sin número<");
    const quiet = renderToStaticMarkup(
      es(<RecentUndelivered recent={{ sends: 0, undelivered: 0, byCode: {}, byPhone: {} }} selectedWabaId="W" phones={[]} />),
    );
    expect(quiet).toContain("sin envíos");
    expect(quiet).not.toContain("destructive");
    expect(quiet).not.toContain("<ul");
  });

  test("the count row names the sends Meta did not deliver", () => {
    const html = renderToStaticMarkup(
      es(<StatusCounts label="messages" counts={{ sent: 180 }} target="messages" undelivered={41} />),
    );
    expect(html).toContain("no entregado <span");
    expect(html).toContain(">41<");
    expect(renderToStaticMarkup(es(<StatusCounts label="messages" counts={{ sent: 180 }} target="messages" />))).not.toContain(
      "no entregado",
    );
    expect(
      renderToStaticMarkup(es(<StatusCounts label="deliveries" counts={{ delivered: 1 }} target="deliveries" undelivered={41} />)),
    ).not.toContain("no entregado");
  });

  test("event kinds take their Spanish plural, and unknown kinds read as themselves", () => {
    const labels = eventCountEntries({ reply: 0, delivered: 2, button: 4 }, logs.es.kinds).map((entry) => entry.label);
    expect(labels).toEqual(["respuestas", "ecos", "entregado", "button"]);
    const batch = JSON.stringify({ events: [{ type: "reply" }, { type: "reply" }, { type: "read" }] });
    expect(batchEventSummary(batch, logs.es)).toBe("2 respuestas · 1 leído");
    expect(batchEventSummary("", logs.es)).toBe("contenido caducado");
  });
});

describe("health lines and failure copy in Spanish", () => {
  const unhealthy = {
    name: "eccos",
    version: "1",
    health: "unhealthy",
    connection: { wabaId: "W", phoneNumberId: "P", displayPhone: "+34", connectedAt: null },
    counts: { inbound: 0, outbound: {}, deliveries: { pending: 1 } },
    signals: { reason: "circuit_open", failedBatchAt: null, transientFailedLastHour: 0, retryableFailed: 0 },
  } as unknown as GatewayStatus;

  test("banners, their doors and the held sentence", () => {
    const reading = healthReading(unhealthy, false, 30, "send_blocked", statusMessages.es);
    expect(reading.label).toBe("Unhealthy");
    expect(reading.banners.map((banner) => banner.detail)).toEqual([
      "Falla el reenvío a tu servidor; se reintenta automáticamente.",
      "1 evento espera un destino de reenvío. Guarda uno y se envía enseguida. Se borra 30 días después de llegar.",
      "Meta está rechazando los envíos de este número.",
    ]);
    expect(reading.banners[0]?.action?.label).toBe("Revisar webhooks");
  });

  test("Meta codes, refused connections and admin-only pages", () => {
    expect(metaErrorCopy("131026", null, errors.es.meta).title).toBe("El destinatario no puede recibir mensajes");
    expect(metaErrorCopy("999999", "Something odd", errors.es.meta)).toMatchObject({
      title: "No se ha podido enviar el mensaje",
      detail: "Something odd",
    });
    expect(metaErrorCopy("999999", null, errors.es.meta).detail).toBe("La consola todavía no tiene una descripción para este código.");
    expect(outboundErrorReading(null, { errorCode: "131047" }, errors.es.meta)?.title).toBe("Fuera de la ventana de 24 horas");
    expect(tokenConnectFailureCopy("no_access", "Unsupported get request.", errors.es.tokenConnect).detail).toContain("Meta dijo: Unsupported");
    expect(tokenConnectFailureCopy("owned", null, errors.es.tokenConnect).title).toBe("Ya está conectada en otro sitio");
    expect(failureCopy({ ok: false, kind: "unauthenticated", error: "x" }, errors.es.failure).title).toBe("Sesión cerrada");
  });

  test("a workspace switch error and a re-check error are worded at render", () => {
    expect(errors.es.workspaceSwitch("no es miembro")).toBe("No se ha podido cambiar de espacio de trabajo (no es miembro). Vuelve a intentarlo.");
    expect(errors.it.recheck("boom")).toContain("boom");
  });
});
