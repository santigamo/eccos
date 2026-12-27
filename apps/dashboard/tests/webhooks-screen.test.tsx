import { describe, expect, test } from "bun:test";
import { installServerFnMocks } from "./helpers/server-fn-mocks";
import { renderToStaticMarkup } from "react-dom/server";
import type { SubscriberConfig } from "@eccos/gateway-contract";

/**
 * The Webhooks page (`routes/webhooks.tsx`) — its panels, and the two readings
 * behind its facts strip.
 *
 * WHAT THESE TESTS CANNOT REACH. This suite is `bun test` with
 * `renderToStaticMarkup` and no DOM (deliberately — see
 * `tests/masthead-breadcrumb.test.tsx`). So the page itself is not rendered:
 * its facts strip is built out of router `Link`s, which need a RouterProvider.
 * What is covered instead is everything that decides what those cells SAY
 * (`lib/forwarding.ts`, pure) plus every panel below the strip, each of which
 * is prop-driven for exactly this reason.
 *
 * Not covered here, and not coverable without a DOM: that `Generate` fills the
 * field, that `Show` reveals it, that the confirm appears after a click, and
 * that Save clears the box. The components those states belong to are exported
 * and rendered directly with the state they would be in, which pins the rules
 * (`Show` exists only while unsaved) without pretending the interaction was
 * exercised.
 */

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { ForwardingTargetPanel, RemoveTargetConfirm, SigningSecretField } = await import(
  "../src/components/dashboard/forwarding-target"
);
const { ReturnOriginPanel } = await import("../src/components/dashboard/return-origin");
const { FromMetaPanel, ReceiverNotices, ReceiverReference, ResponseTimeCell } = await import(
  "../src/routes/webhooks"
);
const { circuitReading, failedAttempts, fmtDuration, forwardingTag, readLastForward, slowAnswerMs } =
  await import(
  "../src/lib/forwarding"
);

const CONFIGURED: SubscriberConfig = {
  url: "https://receiver.example/hook",
  hasSecret: true,
  lastForward: null,
};

const EMPTY: SubscriberConfig = { url: null, hasSecret: false, lastForward: null };

function stripRounded(html: string): string {
  // `rounded-(--frame-radius)` and friends resolve to 0 (app.css pins every
  // `--radius-*` to 0), so token-based utilities are square already.
  return html
    .replace(/rounded-none/g, "")
    .replace(/rounded-\([^)]*\)/g, "")
    .replace(/rounded-\[[^\]]*\]/g, "");
}

describe("forwardingTag", () => {
  test("reports configuration, and offers nothing to toggle", () => {
    // A tag that reads as a switch but is not one lies about the interaction
    // contract: every value here is a fact, including `paused`, which is the
    // gateway's circuit breaker and not the operator's.
    expect(forwardingTag(CONFIGURED)).toBe("forwarding");
    expect(forwardingTag(EMPTY)).toBe("no target");
  });

  test("reads paused while the breaker is set, without the clock", () => {
    // Past or future, `circuitOpenUntil` set means not forwarding normally.
    expect(forwardingTag({ ...CONFIGURED, circuitOpenUntil: 1 })).toBe("paused");
    expect(forwardingTag({ ...CONFIGURED, circuitOpenUntil: null })).toBe("forwarding");
    expect(forwardingTag({ ...EMPTY, circuitOpenUntil: 1 })).toBe("no target");
  });
});

describe("readLastForward", () => {
  test("a row that has not finished reports when it was QUEUED", () => {
    // THE RULE THIS MODULE EXISTS FOR. `finishedAt: null` means the row has not
    // finished — queued, held for want of a target, or between retries — and
    // its only timestamp is when the batch arrived. Falling back to `createdAt`
    // as a completion time turns "queued 15 days ago" into "delivered 15 days
    // ago", which is the confusion the column was added to end.
    const reading = readLastForward({
      status: "pending",
      attempts: 0,
      createdAt: 1_700_000_000_000,
      finishedAt: null,
      lastError: null,
    });
    expect(reading).toEqual({
      status: "pending",
      moment: "queued",
      at: 1_700_000_000_000,
      attempts: 0,
      lastError: null,
      durationMs: null,
    });
  });

  test("carries how long the receiver took on the last attempt", () => {
    const reading = readLastForward({
      status: "delivered",
      attempts: 1,
      createdAt: 1_700_000_000_000,
      finishedAt: 1_700_000_001_000,
      lastError: null,
      durationMs: 850,
    });
    expect(reading?.durationMs).toBe(850);
  });

  test("a finished row reports the terminal moment, not the arrival", () => {
    const reading = readLastForward({
      status: "failed",
      attempts: 6,
      createdAt: 1_700_000_000_000,
      finishedAt: 1_700_000_600_000,
      lastError: "subscriber returned 502",
    });
    expect(reading?.moment).toBe("finished");
    expect(reading?.at).toBe(1_700_000_600_000);
    expect(reading?.lastError).toBe("subscriber returned 502");
  });

  test("nothing enqueued yet is null, not a zeroed row", () => {
    expect(readLastForward(null)).toBeNull();
  });
});

const NOW = 1_800_000_000_000;

describe("receiver latency", () => {
  test("formats answer times the way the reference states them", () => {
    expect(fmtDuration(850)).toBe("850ms");
    expect(fmtDuration(2_800)).toBe("2.8s");
    // Rounded before the threshold, so a near-second never reads "1000ms".
    expect(fmtDuration(999.6)).toBe("1.0s");
  });

  test("shows the typical and slow answer, with the sample count", () => {
    const html = renderToStaticMarkup(
      <ResponseTimeCell latency={{ p50Ms: 850, p95Ms: 1_200, samples: 50 }} />,
    );
    expect(html).toContain("Response time");
    expect(html).toContain("850ms");
    expect(html).toContain("typical answer (p50)");
    expect(html).toContain("1.2s");
    expect(html).toContain("50</span> deliveries");
    expect(html).not.toContain("text-warning-foreground");
  });

  test("the value says its caption to assistive tech, which the caption cannot", () => {
    const html = renderToStaticMarkup(
      <ResponseTimeCell latency={{ p50Ms: 850, p95Ms: 1_200, samples: 50 }} />,
    );
    expect(html).toContain('<span class="sr-only"> typical answer (p50)</span>');
    expect(renderToStaticMarkup(<ResponseTimeCell latency={null} />)).toContain(
      '<span class="sr-only"> no answers timed yet</span>',
    );
  });

  test("one sample is one delivery", () => {
    const html = renderToStaticMarkup(
      <ResponseTimeCell latency={{ p50Ms: 400, p95Ms: 400, samples: 1 }} />,
    );
    expect(html).toContain("1</span> delivery");
    expect(html).not.toContain("deliveries");
  });

  test("a p95 past 2s takes the warning ink", () => {
    const html = renderToStaticMarkup(
      <ResponseTimeCell latency={{ p50Ms: 1_000, p95Ms: 2_800, samples: 50 }} />,
    );
    expect(html).toContain("text-warning-foreground");
  });

  test("nothing timed yet is an em-dash", () => {
    const html = renderToStaticMarkup(<ResponseTimeCell latency={null} />);
    expect(html).toContain("—");
    expect(html).toContain("no answers timed yet");
  });

  test("slow means a p95 strictly over 2s", () => {
    const at = (p95Ms: number) =>
      slowAnswerMs({ ...CONFIGURED, latency: { p50Ms: 500, p95Ms, samples: 50 } });
    expect(at(2_000)).toBeNull();
    expect(at(2_001)).toBe(2_001);
    expect(slowAnswerMs({ ...CONFIGURED, latency: null })).toBeNull();
    expect(slowAnswerMs(CONFIGURED)).toBeNull();
  });

  test("with no target there is no receiver to call slow", () => {
    // The samples are delivery rows, and they outlive a removed target.
    expect(
      slowAnswerMs({ ...EMPTY, latency: { p50Ms: 1_000, p95Ms: 2_800, samples: 50 } }),
    ).toBeNull();
  });
});

describe("circuitReading", () => {
  test("a future reopen time is a pause, a past one a pending test delivery", () => {
    expect(
      circuitReading({ ...CONFIGURED, circuitOpenUntil: NOW + 60_000, consecutiveFailures: 5 }, NOW),
    ).toEqual({ state: "paused", until: NOW + 60_000, failures: 5 });
    expect(
      circuitReading({ ...CONFIGURED, circuitOpenUntil: NOW - 1, consecutiveFailures: 6 }, NOW),
    ).toEqual({ state: "testing", failures: 6 });
  });

  test("closed, absent on an older gateway, or with no target, read as no breaker", () => {
    expect(circuitReading({ ...CONFIGURED, circuitOpenUntil: null }, NOW)).toBeNull();
    expect(circuitReading(CONFIGURED, NOW)).toBeNull();
    expect(circuitReading({ ...EMPTY, circuitOpenUntil: NOW + 60_000 }, NOW)).toBeNull();
  });

  test("a missing or zero failure count is never printed as a number", () => {
    expect(failedAttempts(null)).toBe("repeated failed attempts");
    expect(failedAttempts(0)).toBe("repeated failed attempts");
    expect(failedAttempts(1)).toBe("1 failed attempt");
  });
});

describe("ReceiverNotices", () => {
  const render = (config: SubscriberConfig, retentionDays?: number) =>
    renderToStaticMarkup(
      <ReceiverNotices config={config} now={NOW} retentionDays={retentionDays} />,
    );

  test("an open breaker says until when, why, and how long events wait", () => {
    const html = render(
      { ...CONFIGURED, circuitOpenUntil: NOW + 60_000, consecutiveFailures: 5 },
      30,
    );
    expect(html).toContain("Forwarding paused until");
    expect(html).toContain("15 Jan 2027, 08:01");
    expect(html).toContain("after 5 failed attempts");
    expect(html).toContain("forwarding resumes if it answers");
    // `pruneExpired` deletes waiting rows, so the copy states the bound.
    expect(html).toContain("Queued events wait; each is deleted 30 days after it arrived.");
    expect(html).not.toContain("kept");
  });

  test("an omitted failure count still reads as a sentence", () => {
    const html = render({ ...CONFIGURED, circuitOpenUntil: NOW + 60_000 });
    expect(html).toContain("after repeated failed attempts");
    expect(html).toContain("when its retention window ends");
  });

  test("a pause that has ended says the next delivery is the test, not that one is out", () => {
    const html = render({ ...CONFIGURED, circuitOpenUntil: NOW - 1, consecutiveFailures: 5 });
    expect(html).toContain("The pause has ended: the next delivery tests your server");
    expect(html).not.toContain("paused until");
    expect(html).not.toContain("going out");
  });

  test("a slow receiver is told what to do, with the docs", () => {
    const html = render({ ...CONFIGURED, latency: { p50Ms: 1_000, p95Ms: 2_800, samples: 50 } });
    expect(html).toContain("2.8s");
    expect(html).toContain("Answer 2xx as soon as the batch is stored");
    expect(html).toContain("https://docs.eccos.chat/webhooks#acknowledging-and-retrying");
  });

  test("a paused, slow receiver gets both notices", () => {
    const html = render({
      ...CONFIGURED,
      latency: { p50Ms: 1_000, p95Ms: 2_800, samples: 50 },
      circuitOpenUntil: NOW + 60_000,
      consecutiveFailures: 5,
    });
    expect(html).toContain("Forwarding paused until");
    expect(html).toContain("Answer 2xx as soon as the batch is stored");
  });

  test("says nothing on a healthy receiver, or on a gateway without the fields", () => {
    // The live region stays mounted, empty, so a later notice is announced.
    const empty = '<output aria-live="polite"></output>';
    expect(
      render({
        ...CONFIGURED,
        latency: { p50Ms: 300, p95Ms: 900, samples: 50 },
        circuitOpenUntil: null,
        consecutiveFailures: 0,
      }),
    ).toBe(empty);
    expect(render(CONFIGURED)).toBe(empty);
  });
});

describe("ReturnOriginPanel", () => {
  test("is shown to platforms only", () => {
    expect(renderToStaticMarkup(<ReturnOriginPanel platform={null} />)).toBe("");
    expect(renderToStaticMarkup(<ReturnOriginPanel platform={{ returnOrigin: null }} />)).toContain("Return origin");
  });

  test("says connect sessions are refused until an origin is set, and offers nothing to remove", () => {
    const unset = renderToStaticMarkup(<ReturnOriginPanel platform={{ returnOrigin: null }} />);
    expect(unset).toContain("Connect sessions are refused until you set one");
    expect(unset).not.toContain("Remove origin");
  });

  test("pre-fills the stored origin and offers to remove it", () => {
    const set = renderToStaticMarkup(<ReturnOriginPanel platform={{ returnOrigin: "https://app.example.com" }} />);
    expect(set).toContain('value="https://app.example.com"');
    expect(set).toContain("Remove origin");
    expect(set).not.toContain("refused until");
  });
});

describe("ForwardingTargetPanel", () => {
  const configured = renderToStaticMarkup(
    <ForwardingTargetPanel config={CONFIGURED} />,
  );
  const empty = renderToStaticMarkup(<ForwardingTargetPanel config={EMPTY} />);
  const overridden = renderToStaticMarkup(
    <ForwardingTargetPanel config={CONFIGURED} override={{ wabaId: "waba-a", url: "https://own.example/hook" }} />,
  );

  test("shows a number's own target, and the way back to the workspace's", () => {
    expect(overridden).toContain("This number&#x27;s own target");
    expect(overridden).toContain("https://own.example/hook");
    expect(overridden).toContain("Use the workspace target");
    expect(configured).not.toContain("Use the workspace target");
  });

  test("holds what else the target gets under Save, outside the form", () => {
    const html = renderToStaticMarkup(
      <ForwardingTargetPanel config={CONFIGURED}>
        <p>besides</p>
      </ForwardingTargetPanel>,
    );
    expect(html).toMatch(/>Save<.*<\/form>.*<p>besides<\/p>/s);
  });

  test("pre-fills the stored URL and offers to remove it", () => {
    expect(configured).toContain('value="https://receiver.example/hook"');
    expect(configured).toContain("Remove target");
  });

  test("with no target it is a structured empty state, and the form is the action", () => {
    // Data rule 6: a machine-voice label plus one sentence saying what will
    // appear — never a lone muted line, and no action of its own, because the
    // form directly below IS the action. The sentence is only honest because
    // the gateway now HOLDS the queue while no target exists.
    expect(empty).toContain("No forwarding target");
    expect(empty).toContain("Conversations works without it");
    // Nothing to remove, so no dead control (data rule 5).
    expect(empty).not.toContain("Remove target");
  });

  test("the empty state says the hold is bounded, not an archive", () => {
    // `pruneExpired` DELETES a held row past the content window, so a promise
    // that events are simply "not lost" would outlive the storage backing it.
    // This assertion exists so that copy cannot drift back.
    expect(empty).toContain("when its retention window ends");
    expect(
      renderToStaticMarkup(<ForwardingTargetPanel config={EMPTY} retentionDays={30} />),
    ).toContain("30 days after it arrived");
    // The other half of the promise: saving is what sends the backlog.
    expect(empty).toContain("saving a target sends everything still held");
    expect(empty).not.toContain("not lost");
  });

  test("the secret is write-only, and says so in the functional register", () => {
    expect(configured).toContain('id="subscriber-secret"');
    expect(configured).toContain('type="password"');
    expect(configured).toContain("Write-only");
    expect(configured).toContain("deliveries");
    // The recovery path is rotation, never a reveal — the stored value never
    // comes back out of the gateway (docs/threat-model.md).
    expect(configured).toContain("set a new one here and on your server");
  });

  test("Save is the page's one primary; everything else is a ghost", () => {
    // The brand glow marks exactly one action per view. `Remove target` and
    // `Generate` are ghosts: `--ghost-fill` under a `--line-strong` edge.
    // `shadow-(--caustic)` exactly once: the primary variant also carries
    // `hover:shadow-(--caustic-hi)`, so a bare "--caustic" count would read 2
    // for one button.
    expect(configured.match(/shadow-\(--caustic\)/g)?.length).toBe(1);
    expect(configured).toContain("Save");
    expect(configured).toContain("border-(--line-strong)");
    expect(configured).toContain("bg-(--ghost-fill)");
  });

  test("keeps the two laws: square corners, machine-voice labels", () => {
    expect(stripRounded(configured)).not.toMatch(/rounded-/);
    expect(configured).toContain(
      "text-[11px] font-medium tracking-wider text-muted-foreground uppercase",
    );
  });

  test("no confirm and no notice at rest", () => {
    // Both are answers to something that has happened; rendering either at rest
    // would announce an event nobody triggered.
    expect(configured).not.toContain("Remove the forwarding target?");
    expect(configured).not.toContain("Saved.");
  });
});

describe("SigningSecretField", () => {
  const empty = renderToStaticMarkup(
    <SigningSecretField
      value=""
      revealed={false}
      hasStoredSecret
      onChange={() => {}}
      onGenerate={() => {}}
      onToggleReveal={() => {}}
    />,
  );
  const unsaved = renderToStaticMarkup(
    <SigningSecretField
      value="deadbeef"
      revealed={false}
      hasStoredSecret
      onChange={() => {}}
      onGenerate={() => {}}
      onToggleReveal={() => {}}
    />,
  );
  const shown = renderToStaticMarkup(
    <SigningSecretField
      value="deadbeef"
      revealed
      hasStoredSecret
      onChange={() => {}}
      onGenerate={() => {}}
      onToggleReveal={() => {}}
    />,
  );

  test("show/hide exists ONLY while an unsaved value is in the field", () => {
    // INVARIANT. The console may reveal what it is still holding and nothing
    // else: after a save the field is cleared and `hasSecret` is the only trace
    // left, so a reveal control on an empty box would promise something no read
    // can deliver.
    expect(empty).not.toContain(">Show<");
    expect(unsaved).toContain(">Show<");
    expect(shown).toContain(">Hide<");
  });

  test("revealing only unmasks a value that has not been saved", () => {
    expect(shown).toContain('type="text"');
    expect(unsaved).toContain('type="password"');
    // Even asked to reveal, an empty field stays a password field — the flag
    // cannot outlive the value it was set for.
    const revealedButEmpty = renderToStaticMarkup(
      <SigningSecretField
        value=""
        revealed
        hasStoredSecret
        onChange={() => {}}
        onGenerate={() => {}}
        onToggleReveal={() => {}}
      />,
    );
    expect(revealedButEmpty).toContain('type="password"');
  });

  test("Generate is always there, and the placeholder says what blank means", () => {
    expect(empty).toContain("Generate");
    expect(empty).toContain("leave blank to keep the stored secret");
    const none = renderToStaticMarkup(
      <SigningSecretField
        value=""
        revealed={false}
        hasStoredSecret={false}
        onChange={() => {}}
        onGenerate={() => {}}
        onToggleReveal={() => {}}
      />,
    );
    expect(none).toContain("no secret set");
  });
});

describe("RemoveTargetConfirm", () => {
  const html = renderToStaticMarkup(
    <RemoveTargetConfirm busy={false} onCancel={() => {}} onConfirm={() => {}} />,
  );

  test("says what removal costs, which is not what an operator fears", () => {
    // The queue is HELD while no target is configured, so removing one does not
    // burn attempts or fail rows. Saying so is the difference between a confirm
    // that informs and one that only delays.
    expect(html).toContain("events wait in the queue");
    expect(html).toContain("The signing secret is kept.");
    expect(html).toContain("Cancel");
  });

  test("confirming is a ghost, not a second primary", () => {
    expect(html).not.toContain("--caustic");
    expect(html).toContain("border-(--line-strong)");
  });
});

describe("FromMetaPanel", () => {
  const html = renderToStaticMarkup(
    <FromMetaPanel
      callbackUrl="https://gateway.example/webhook/waba-a"
      connectedAt="2026-09-01T10:00:00.000Z"
      wabaId="waba-a"
    />,
  );

  test("shows the other leg of the plumbing, with the handshake beside it", () => {
    // Re-subscribe moved here from /settings: it belongs next to the callback
    // URL it re-subscribes, and the page then shows both directions —
    // Meta → Eccos here, Eccos → your receiver above.
    expect(html).toContain("From Meta");
    expect(html).toContain("Callback URL");
    expect(html).toContain("https://gateway.example/webhook/waba-a");
    expect(html).toContain("Connected at");
    expect(html).toContain('dateTime="2026-09-01T10:00:00Z"');
    expect(html).toContain("Re-subscribe");
  });

  test("a missing callback URL is an em-dash, not a blank row", () => {
    const unknown = renderToStaticMarkup(
      <FromMetaPanel callbackUrl={null} connectedAt={null} />,
    );
    expect(unknown).toContain("—");
  });

  test("its action is a ghost: the one primary belongs to Save", () => {
    expect(html).not.toContain("--caustic");
    expect(html).toContain("border-(--line-strong)");
    expect(stripRounded(html)).not.toMatch(/rounded-/);
  });
});

describe("ReceiverReference", () => {
  const html = renderToStaticMarkup(<ReceiverReference />);

  test("states the forwarding contract as the gateway actually implements it", () => {
    // Every line here was read out of `apps/gateway/src/gateway.ts` and
    // `packages/core/src/signature.ts`, not out of a design document. If the
    // forwarder changes, this panel is wrong until it changes too.
    expect(html).toContain("POST · content-type: application/json");
    expect(html).toContain('{ &quot;wabaId&quot;: &quot;…&quot;, &quot;events&quot;: [ … ] }');
    expect(html).toContain("x-eccos-signature");
    expect(html).toContain("sha256=&lt;HMAC-SHA256 hex of the raw body&gt;");
    expect(html).toContain("x-webhook-event");
    expect(html).toContain("the first event&#x27;s type");
    expect(html).toContain("x-idempotency-key");
    expect(html).toContain("the batch&#x27;s key, the same on every retry");
    expect(html).toContain("6 attempts · 5s to 1h, ×5 each time, ±10% jitter");
    expect(html).toContain("5s per attempt");
    expect(html).toContain("under 2s");
    expect(html).toContain("Answer 2xx once the batch is stored, then process it.");
    expect(html).toContain("after 5 failures in a row · 30s up to 10min");
    expect(html).toContain("refused");
    expect(html).toContain("any 2xx");
  });

  test("says the signature is conditional, because it is", () => {
    // `forwardOne` only sets the header when a secret is stored. A receiver
    // told to verify unconditionally would reject every unsigned delivery it
    // was configured to accept.
    expect(html).toContain("Sent only while a signing secret is set.");
  });

  test("is reference, not state: quiet, square, and free of controls", () => {
    expect(html).not.toContain("<button");
    expect(html).not.toContain("--caustic");
    expect(stripRounded(html)).not.toMatch(/rounded-/);
  });
});
