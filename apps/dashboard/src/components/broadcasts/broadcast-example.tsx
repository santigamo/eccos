import { useMessages } from "../../i18n/context";
import { broadcasts } from "../../messages/broadcasts";
import { MACHINE_CLASS } from "../dashboard/plain-table";
import { ExampleStep } from "../sending/first-run";
import { WhatsAppPreview } from "../templates/whatsapp-preview";

/** The /broadcasts first-run example: a list, the message each row becomes, the report. */
export function BroadcastExample() {
  const all = useMessages(broadcasts);
  const m = all.list.example;
  return (
    <>
      <ExampleStep step={1} title={m.listTitle} note={m.listNote}>
        <table className="w-full border-collapse font-mono text-xs">
          <thead>
            <tr className="border-b border-(--line) text-left text-muted-foreground">
              {m.headers.map((header) => (
                <th key={header} className="pb-1 font-normal">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {m.rows.map(([phone, name, day]) => (
              <tr key={phone} className="text-foreground">
                <td className="pt-1.5">{phone}</td>
                <td className="pt-1.5">{name}</td>
                <td className="pt-1.5">{day}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m-0 mt-1 font-mono text-xs text-muted-foreground">{m.more(2429)}</p>
      </ExampleStep>
      <ExampleStep step={2} title={m.messageTitle} note={m.messageNote}>
        <WhatsAppPreview
          businessName={m.business}
          header={null}
          body={m.body}
          bodyValues={m.values}
          markValues
        />
      </ExampleStep>
      <ExampleStep step={3} title={m.reportTitle} tag={all.states.sending} tone="neutral" note={m.reportNote}>
        <dl className="m-0 grid grid-cols-3 gap-2">
          {m.report.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <dt className={MACHINE_CLASS}>{label}</dt>
              <dd className="m-0 font-pixel text-xl text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 mt-2 text-xs text-muted-foreground">
          {m.reportRead} <span className="text-destructive-foreground">{m.reportFailed}</span>
        </p>
      </ExampleStep>
    </>
  );
}
