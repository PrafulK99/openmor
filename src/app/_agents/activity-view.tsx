// The merchant agent activity page body. Agent names and product names are data (self-reported
// or merchant-supplied): React escapes them, and they never go into a link or attribute other
// than title text. No buyer data is shown.
import type { AgentActivity } from "@/core/agent-activity";
import { ACTIVITY_RANGES } from "@/core/agent-activity";
import { AGENT_EVENT_TYPES } from "@/core/agent-events";
import { AutoRefresh } from "./auto-refresh";
import styles from "./agents.module.css";
import { EVENT_LABEL, formatUtc, funnelBars, shortId, STEP_LABEL } from "./view";

export function ActivityView({ activity, path }: { activity: AgentActivity; path: string }) {
  const bars = funnelBars(activity);
  return (
    <main className={styles.root}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Agent activity</h1>
          <p className={styles.sub}>
            {activity.merchant.name} · last {activity.days} days · updated {formatUtc(activity.generatedAt)}
          </p>
        </div>
        <div className={styles.controls}>
          <nav className={styles.range} aria-label="Time range">
            {ACTIVITY_RANGES.map((d) => (
              <a key={d} href={`${path}?days=${d}`} aria-current={d === activity.days ? "page" : undefined}>
                {d} days
              </a>
            ))}
          </nav>
          <AutoRefresh />
        </div>
      </header>

      {activity.merchant.isTest && (
        <p className={styles.banner}>Test mode: this activity comes from test purchases, not real sales.</p>
      )}

      <section className={styles.section} aria-labelledby="funnel-h">
        <h2 id="funnel-h">Funnel</h2>
        <ol className={styles.funnel}>
          {bars.map((b) => (
            <li key={b.type} className={styles.step} title={b.title}>
              <span>{b.label}</span>
              <span className={styles.track} aria-hidden="true">
                <span
                  className={styles.bar}
                  style={{ display: "block", width: `${b.widthPercent}%` }}
                  {...(b.count === 0 ? { "data-empty": "" } : {})}
                />
              </span>
              <span className={styles.value}>
                <strong>{b.count}</strong>
                {b.conversion && <span className={styles.conversion}>{b.conversion}</span>}
              </span>
            </li>
          ))}
        </ol>
        <p className={styles.note}>
          A search counts once per agent search that showed your products. Checkouts count new orders only; paid comes
          from Dodo&apos;s payment webhook; delivered is the first time the buyer&apos;s agent fetched the licence key or
          access.
        </p>
      </section>

      <section className={styles.section} aria-labelledby="agents-h">
        <h2 id="agents-h">Agents</h2>
        {activity.agents.length === 0 ? (
          <p className={styles.empty}>No agent activity in this period.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Agent</th>
                  {AGENT_EVENT_TYPES.map((t) => (
                    <th key={t} scope="col" className={styles.num}>
                      {STEP_LABEL[t]}
                    </th>
                  ))}
                  <th scope="col">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {activity.agents.map((a) => (
                  <tr key={a.name}>
                    <td className={styles.name} title={a.name}>
                      {a.name}
                    </td>
                    {AGENT_EVENT_TYPES.map((t) => (
                      <td key={t} className={styles.num}>
                        {a.counts[t]}
                      </td>
                    ))}
                    <td>{formatUtc(a.lastSeenAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={styles.note}>Agent names are reported by the agents themselves and are not verified.</p>
      </section>

      <section className={styles.section} aria-labelledby="timeline-h">
        <h2 id="timeline-h">Latest events</h2>
        {activity.timeline.length === 0 ? (
          <p className={styles.empty}>Nothing yet. Events appear here within seconds of an agent&apos;s call.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Event</th>
                  <th scope="col">Agent</th>
                  <th scope="col">Product</th>
                  <th scope="col">Order</th>
                </tr>
              </thead>
              <tbody>
                {activity.timeline.map((e) => (
                  <tr key={e.id}>
                    <td>{formatUtc(e.createdAt)}</td>
                    <td>{EVENT_LABEL[e.type]}</td>
                    <td className={styles.name} title={e.agentName}>
                      {e.agentName}
                    </td>
                    <td className={styles.name}>{e.productName ?? (e.productId ? "Removed product" : "—")}</td>
                    <td>{shortId(e.orderId) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
