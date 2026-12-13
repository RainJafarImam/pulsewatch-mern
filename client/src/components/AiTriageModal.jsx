import { useEffect, useState } from 'react';

export default function AiTriageModal({ result, onClose }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!result) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [result, onClose]);

  if (!result) return null;

  const { serviceName, analyzedLogsCount = 0, triage } = result;
  const isGemini = triage.source === 'gemini';
  const severityClass = `severity-${(triage.severity || 'p3').toLowerCase()}`;

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(triage.statusUpdateSummary || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-triage-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <p className="modal-eyebrow">AI Incident Copilot</p>
            <h2 id="ai-triage-title" className="modal-title">
              {serviceName}
            </h2>
          </div>

          <button
            type="button"
            className="btn btn-secondary modal-close"
            onClick={onClose}
            aria-label="Close AI diagnosis dialog"
          >
            Close
          </button>
        </div>

        <div className="modal-badges">
          <span className={`severity-badge ${severityClass}`}>
            Severity: {triage.severity}
          </span>
          <span className={`source-badge ${isGemini ? 'source-gemini' : 'source-fallback'}`}>
            {isGemini ? 'Gemini AI' : 'Fallback'}
          </span>
          <span className="logs-count-badge">
            Analyzed {analyzedLogsCount} recent {analyzedLogsCount === 1 ? 'check' : 'checks'}
          </span>
        </div>

        <div className="modal-section">
          <h3>Likely Root Cause</h3>
          <p>{triage.likelyRootCause}</p>
        </div>

        <div className="modal-section">
          <h3>3-Step DevOps Runbook</h3>
          <ol className="runbook-list">
            {(triage.recommendedActions || []).map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="modal-section">
          <div className="summary-header-row">
            <h3>Status Update Draft</h3>
            <button
              type="button"
              className="btn btn-accent"
              onClick={handleCopySummary}
            >
              {copied ? 'Copied!' : 'Copy Incident Update'}
            </button>
          </div>
          <blockquote className="status-draft">{triage.statusUpdateSummary}</blockquote>
        </div>
      </div>
    </div>
  );
}
