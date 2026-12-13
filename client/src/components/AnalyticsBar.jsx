export default function AnalyticsBar({ analytics }) {
  const {
    totalServices = 0,
    overallUptimePercent = 100,
    avgLatencyMs = 0,
    downCount = 0,
  } = analytics || {};

  return (
    <section className="analytics-grid" aria-label="Fleet analytics summary">
      <div className="analytics-card">
        <span className="analytics-label">Total</span>
        <strong className="analytics-value">{totalServices}</strong>
      </div>

      <div className="analytics-card analytics-uptime">
        <span className="analytics-label">Uptime %</span>
        <strong className="analytics-value">{overallUptimePercent}%</strong>
      </div>

      <div className="analytics-card">
        <span className="analytics-label">Avg Latency</span>
        <strong className="analytics-value">{avgLatencyMs} ms</strong>
      </div>

      <div className="analytics-card analytics-down">
        <span className="analytics-label">Down</span>
        <strong className="analytics-value">{downCount}</strong>
      </div>
    </section>
  );
}
