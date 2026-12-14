import { useState } from 'react';

export default function ServiceForm({ service, onCreate, onSave, onCancel }) {
  const isEditing = Boolean(service);
  const [name, setName] = useState(service?.name || '');
  const [url, setUrl] = useState(service?.url || '');
  const [expectedStatusCode, setExpectedStatusCode] = useState(
    String(service?.expectedStatusCode ?? 200)
  );
  const [latencyThresholdMs, setLatencyThresholdMs] = useState(
    String(service?.latencyThresholdMs ?? 1500)
  );
  const [tag, setTag] = useState((service?.tags || []).join(', '));
  const [incidentNote, setIncidentNote] = useState(service?.incidentNote || '');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    const parsedTags = tag
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    if (!trimmedName) {
      setError('Service name is required.');
      return;
    }
    if (!trimmedUrl) {
      setError('Endpoint URL is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: trimmedName,
        url: trimmedUrl,
        expectedStatusCode: Number(expectedStatusCode) || 200,
        latencyThresholdMs: Number(latencyThresholdMs) || 1500,
        tags: parsedTags,
      };
      if (isEditing) {
        payload.incidentNote = incidentNote.trim();
        await onSave(payload);
      } else {
        await onCreate(payload);
        setName('');
        setUrl('');
        setExpectedStatusCode('200');
        setLatencyThresholdMs('1500');
        setTag('');
      }
    } catch (err) {
      setError(err.message || 'Failed to add service.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="panel" aria-labelledby={isEditing ? 'edit-service-heading' : 'add-service-heading'}>
      <h2 id={isEditing ? 'edit-service-heading' : 'add-service-heading'} className="panel-title">
        {isEditing ? 'Edit Service' : 'Monitor a New Endpoint'}
      </h2>

      <form className="service-form" onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <label className="field" htmlFor="service-name">
            <span>Name</span>
            <input
              id="service-name"
              name="name"
              type="text"
              autoComplete="off"
              placeholder="e.g., GitHub API"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSubmitting}
            />
          </label>

          <label className="field field-url" htmlFor="service-url">
            <span>URL</span>
            <input
              id="service-url"
              name="url"
              type="url"
              autoComplete="off"
              placeholder="https://api.github.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={isSubmitting}
            />
          </label>

          <label className="field" htmlFor="service-expected-status">
            <span>Expected Status</span>
            <input
              id="service-expected-status"
              name="expectedStatusCode"
              type="number"
              min={100}
              max={599}
              value={expectedStatusCode}
              onChange={(e) => setExpectedStatusCode(e.target.value)}
              disabled={isSubmitting}
            />
          </label>

          <label className="field" htmlFor="service-latency-threshold">
            <span>Latency Threshold (ms)</span>
            <input
              id="service-latency-threshold"
              name="latencyThresholdMs"
              type="number"
              min={50}
              max={30000}
              value={latencyThresholdMs}
              onChange={(e) => setLatencyThresholdMs(e.target.value)}
              disabled={isSubmitting}
            />
          </label>

          <label className="field" htmlFor="service-tag">
            <span>Tags</span>
            <input
              id="service-tag"
              name="tag"
              type="text"
              autoComplete="off"
              placeholder="core, auth"
              maxLength={60}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              disabled={isSubmitting}
            />
          </label>

          {isEditing && (
            <label className="field field-full" htmlFor="service-incident-note">
              <span>Incident Note</span>
              <textarea
                id="service-incident-note"
                name="incidentNote"
                rows={3}
                maxLength={500}
                value={incidentNote}
                onChange={(e) => setIncidentNote(e.target.value)}
                disabled={isSubmitting}
              />
            </label>
          )}

          <div className="form-submit">
            <button type="submit" className="btn btn-accent" disabled={isSubmitting}>
              {isSubmitting ? (isEditing ? 'Saving...' : 'Adding...') : (isEditing ? 'Save Changes' : 'Add Service')}
            </button>
            {isEditing && (
              <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={isSubmitting}>
                Cancel
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="inline-error-banner" role="alert">
            {error}
          </div>
        )}
      </form>
    </section>
  );
}
