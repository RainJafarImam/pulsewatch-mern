import { useEffect, useState } from 'react';
import { getServiceLogs } from '../api.js';

const STATUS_LABELS = {
  operational: 'Operational',
  degraded: 'Degraded',
  down: 'Down',
};

export default function CheckHistoryModal({ service, onClose }) {
  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!service) return undefined;

    let isCurrent = true;
    setLogs([]);
    setError('');
    setIsLoading(true);

    getServiceLogs(service._id)
      .then(({ logs: recentLogs }) => {
        if (isCurrent) setLogs(recentLogs);
      })
      .catch((err) => {
        if (isCurrent) setError(err.message || 'Unable to load check history.');
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [service]);

  useEffect(() => {
    if (!service) return undefined;
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [service, onClose]);

  if (!service) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="check-history-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <p className="modal-eyebrow">Recent Checks</p>
            <h2 id="check-history-title" className="modal-title">
              {service.name}
            </h2>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>

        {isLoading ? (
          <div className="empty-state">Loading check history...</div>
        ) : error ? (
          <div className="inline-error-banner" role="alert">{error}</div>
        ) : logs.length === 0 ? (
          <div className="empty-state">No checks have been recorded for this service yet.</div>
        ) : (
          <ul className="check-history-list">
            {logs.map((log) => (
              <li className="check-history-item" key={log._id}>
                <div className="check-history-header">
                  <time dateTime={log.checkedAt}>
                    {new Date(log.checkedAt).toLocaleString()}
                  </time>
                  <span className={`status-badge badge-${log.status || 'unknown'}`}>
                    {STATUS_LABELS[log.status] || 'Unknown'}
                  </span>
                </div>
                <div className="check-history-metrics">
                  <span>HTTP {log.statusCode ?? '—'}</span>
                  <span>{log.latencyMs} ms</span>
                </div>
                {log.errorMessage && (
                  <p className="check-history-error">{log.errorMessage}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
