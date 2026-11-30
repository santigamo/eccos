import { useMessages } from "../../i18n/context";
import { scheduled } from "../../messages/scheduled";
import { ExampleStep } from "../sending/first-run";
import { WhatsAppPreview } from "../templates/whatsapp-preview";

/** The /scheduled first-run example: booked, moved under the same key, sent on time. */
export function ScheduledExample() {
  const m = useMessages(scheduled);
  const { example, states } = m;
  return (
    <>
      <ExampleStep step={1} title={example.bookedTitle} tag={states.pending} tone="warning" note={example.bookedNote}>
        <p className="m-0 font-mono text-xs text-muted-foreground">appt-8812</p>
        <p className="m-0 mt-1 text-lg font-medium text-foreground">{example.bookedDay}</p>
        <p className="m-0 mt-1 font-mono text-[11px] text-muted-foreground">
          appointment_reminder · en · +34 600 111 222
        </p>
      </ExampleStep>
      <ExampleStep step={2} title={example.movedTitle} tag={states.pending} tone="warning" note={example.movedNote}>
        <p className="m-0 font-mono text-xs text-muted-foreground">appt-8812</p>
        <p className="m-0 mt-1 text-lg font-medium text-foreground">{example.movedDay}</p>
        <p className="m-0 mt-1 text-xs text-muted-foreground">
          {example.was} <s>{example.bookedDay}</s>
        </p>
      </ExampleStep>
      <ExampleStep step={3} title={example.sentTitle} tag={states.sent} tone="success" note={example.sentNote}>
        <WhatsAppPreview
          businessName={example.business}
          header={null}
          body={example.body}
          bodyValues={example.values}
          markValues
        />
      </ExampleStep>
    </>
  );
}
