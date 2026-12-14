const STATUS_LABELS = {
  operational: 'Operational',
  degraded: 'Degraded',
  down: 'Down',
  unknown: 'Unknown',
};

function LatencySparkline({ latencies = [], status }) {
  if (!latencies.length) {
    return (
      <div className="sparkline-empty" title="Run a check to record latency history">
        No latency history yet
      </div>
    );
  }

  const width = 148;
  const height = 30;
  const pad = 4;

  const min = Math.min(...latencies);
  const max = Math.max(...latencies);
  const range = max - min || 1;

  const points = latencies.map((value, idx) => {
    const x =
      latencies.length === 1
        ? width / 2
        : pad + (idx / (latencies.length - 1)) * (width - pad * 2);
    const y =
      latencies.length === 1
        ? height / 2
        : height - pad - ((value - min) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const lastPoint = points[points.length - 1].split(',');
  const strokeColor =
    status === 'down' ? '#b91c1c' : status === 'degraded' ? '#b45309' : '#d4a373';

  return (
    <div className="sparkline-wrap" title={`Last ${latencies.length} check(s): ${latencies.join(' ms, ')} ms`}>
      <span className="sparkline-caption">Last {latencies.length} checks</span>
      <svg
        className="sparkline-svg"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={`Latency trend over last ${latencies.length} checks`}
      >
        {latencies.length > 1 && (
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points.join(' ')}
          />
        )}
        <circle cx={lastPoint[0]} cy={lastPoint[1]} r="3" fill={strokeColor} />
      </svg>
    </div>
  );
}

export default function ServiceCard({
  service,
  isPinging,
  isDiagnosing,
  isDeleting,
  onPing,
  onDiagnose,
  onDelete,
  onEdit,
  onHistory,
}) {
  const statusClass = `badge-${service.status || 'unknown'}`;
  const busy = isPinging || isDiagnosing || isDeleting;

  return (
    <article className="service-card">
      <div className="card-header">
        <div className="card-title-group">
          <h3 className="service-name">{service.name}</h3>
          <a className="service-url" href={service.url} target="_blank" rel="noreferrer">
            {service.url}
          </a>
        </div>
        <span className={`status-badge ${statusClass}`}>
          {STATUS_LABELS[service.status] || 'Unknown'}
        </span>
      </div>

      {service.tags?.length > 0 && (
        <div className="tag-list" aria-label="Service tags">
          {service.tags.map((item) => (
            <span key={item} className="tag-chip">
              {item}
            </span>
          ))}
        </div>
      )}

      <dl className="metrics-row">
        <div>
          <dt>HTTP Code</dt>
          <dd>{service.lastStatusCode ?? '—'}</dd>
        </div>
        <div>
          <dt>Latency</dt>
          <dd>
            {service.lastLatencyMs !== null && service.lastLatencyMs !== undefined
              ? `${service.lastLatencyMs} ms`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Target SLA</dt>
          <dd>
            {service.expectedStatusCode ?? 200} / {service.latencyThresholdMs ?? 1500}ms
          </dd>
        </div>
      </dl>

      <LatencySparkline
        latencies={service.recentLatencies || []}
        status={service.status}
      />

      <div className="card-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onHistory(service)}
        >
          History
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onEdit(service)}
          disabled={busy}
        >
          Edit
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => onPing(service._id)}
          disabled={busy}
        >
          {isPinging ? 'Checking...' : 'Run Check'}
        </button>

        <button
          type="button"
          className="btn btn-accent-outline"
          onClick={() => onDiagnose(service._id)}
          disabled={busy}
        >
          {isDiagnosing ? 'Diagnosing...' : 'AI Diagnose'}
        </button>

        <button
          type="button"
          className="btn btn-danger-ghost"
          onClick={() => onDelete(service._id)}
          disabled={busy}
        >
          {isDeleting ? 'Deleting...' : 'Delete'}
        </button>
      </div>
    </article>
  );
}
