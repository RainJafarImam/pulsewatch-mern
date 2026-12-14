import { useCallback, useEffect, useState } from 'react';
import {
  createService,
  deleteService,
  diagnoseService,
  fetchAnalytics,
  fetchServices,
  pingAllServices,
  pingService,
  updateService,
} from './api.js';
import AiTriageModal from './components/AiTriageModal.jsx';
import AnalyticsBar from './components/AnalyticsBar.jsx';
import CheckHistoryModal from './components/CheckHistoryModal.jsx';
import ServiceCard from './components/ServiceCard.jsx';
import ServiceForm from './components/ServiceForm.jsx';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'operational', label: 'Operational' },
  { value: 'degraded', label: 'Degraded' },
  { value: 'down', label: 'Down' },
  { value: 'unknown', label: 'Unknown' },
];

export default function App() {
  const [services, setServices] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const [pingingIds, setPingingIds] = useState({});
  const [diagnosingIds, setDiagnosingIds] = useState({});
  const [deletingIds, setDeletingIds] = useState({});
  const [triageResult, setTriageResult] = useState(null);
  const [editingService, setEditingService] = useState(null);
  const [historyService, setHistoryService] = useState(null);

  const loadDashboard = useCallback(async (status, search) => {
    setErrorBanner('');
    try {
      const [servicesData, analyticsData] = await Promise.all([
        fetchServices({ status, search }),
        fetchAnalytics(),
      ]);
      setServices(servicesData.services);
      setAnalytics(analyticsData);
    } catch (err) {
      setErrorBanner(err.message || 'Unable to load PulseWatch AI data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDashboard(statusFilter, searchQuery);
    }, 150);
    return () => clearTimeout(timer);
  }, [statusFilter, searchQuery, loadDashboard]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const interval = setInterval(() => {
      loadDashboard(statusFilter, searchQuery);
    }, 30000);
    return () => clearInterval(interval);
  }, [autoRefresh, statusFilter, searchQuery, loadDashboard]);

  async function handleCreate(payload) {
    await createService(payload);
    await loadDashboard(statusFilter, searchQuery);
  }

  async function handleUpdate(payload) {
    await updateService(editingService._id, payload);
    await loadDashboard(statusFilter, searchQuery);
    setEditingService(null);
  }

  async function handlePing(id) {
    setPingingIds((prev) => ({ ...prev, [id]: true }));
    setErrorBanner('');
    try {
      await pingService(id);
      await loadDashboard(statusFilter, searchQuery);
    } catch (err) {
      setErrorBanner(err.message || 'Health check failed.');
    } finally {
      setPingingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }

  async function handleCheckAll() {
    setIsCheckingAll(true);
    setErrorBanner('');
    try {
      await pingAllServices();
      await loadDashboard(statusFilter, searchQuery);
    } catch (err) {
      setErrorBanner(err.message || 'Batch health check failed.');
    } finally {
      setIsCheckingAll(false);
    }
  }

  async function handleDiagnose(id) {
    setDiagnosingIds((prev) => ({ ...prev, [id]: true }));
    setErrorBanner('');
    try {
      const diagnosis = await diagnoseService(id);
      setTriageResult(diagnosis);
    } catch (err) {
      setErrorBanner(err.message || 'AI diagnosis failed.');
    } finally {
      setDiagnosingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }

  async function handleDelete(id) {
    setDeletingIds((prev) => ({ ...prev, [id]: true }));
    setErrorBanner('');
    try {
      await deleteService(id);
      await loadDashboard(statusFilter, searchQuery);
    } catch (err) {
      setErrorBanner(err.message || 'Failed to delete service.');
    } finally {
      setDeletingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <div>
            <h1>PulseWatch AI</h1>
            <p className="subtitle">AI-Powered API Uptime &amp; Incident Copilot</p>
          </div>
        </div>

        <div className="topbar-controls">
          <label className="search-field" htmlFor="service-search">
            <span className="sr-only">Search services</span>
            <input
              id="service-search"
              name="search"
              type="search"
              autoComplete="off"
              placeholder="Search name, URL, or tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>

          <button
            type="button"
            className={`pill auto-refresh-toggle ${autoRefresh ? 'pill-active' : ''}`}
            aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh((active) => !active)}
          >
            Auto-Refresh (30s) {autoRefresh ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            className="btn btn-accent"
            onClick={handleCheckAll}
            disabled={isCheckingAll || isLoading || (analytics?.totalServices ?? 0) === 0}
          >
            {isCheckingAll ? 'Checking All...' : 'Check All Services'}
          </button>
        </div>
      </header>

      <main className="main-content">
        <AnalyticsBar analytics={analytics} />

        <ServiceForm onCreate={handleCreate} />

        <section className="toolbar" aria-label="Filter monitored services">
          <div className="filter-pills" role="tablist">
            {FILTER_OPTIONS.map((option) => {
              const isActive = statusFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`pill ${isActive ? 'pill-active' : ''}`}
                  onClick={() => setStatusFilter(option.value)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <span className="result-count">
            Showing {services.length} {services.length === 1 ? 'service' : 'services'}
          </span>
        </section>

        {errorBanner && (
          <div className="inline-error-banner" role="alert">
            {errorBanner}
          </div>
        )}

        {isLoading ? (
          <div className="empty-state">Loading monitored endpoints...</div>
        ) : services.length === 0 ? (
          <div className="empty-state">
            No matching services found. Add an endpoint above or clear your filters.
          </div>
        ) : (
          <section className="services-grid" aria-label="Monitored services">
            {services.map((service) => (
              <ServiceCard
                key={service._id}
                service={service}
                isPinging={Boolean(pingingIds[service._id])}
                isDiagnosing={Boolean(diagnosingIds[service._id])}
                isDeleting={Boolean(deletingIds[service._id])}
                onPing={handlePing}
                onDiagnose={handleDiagnose}
                onDelete={handleDelete}
                onEdit={setEditingService}
                onHistory={setHistoryService}
              />
            ))}
          </section>
        )}
      </main>

      {editingService && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-service-heading"
          onClick={(event) => {
            if (event.target === event.currentTarget) setEditingService(null);
          }}
        >
          <div className="modal-card">
            <ServiceForm
              key={editingService._id}
              service={editingService}
              onSave={handleUpdate}
              onCancel={() => setEditingService(null)}
            />
          </div>
        </div>
      )}

      <CheckHistoryModal
        service={historyService}
        onClose={() => setHistoryService(null)}
      />

      <AiTriageModal result={triageResult} onClose={() => setTriageResult(null)} />
    </div>
  );
}
