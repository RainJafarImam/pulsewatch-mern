const API_BASE = import.meta.env.VITE_API_URL || '';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }

  return data;
}

export function fetchServices({ status = 'all', search = '' } = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'all') {
    params.set('status', status);
  }
  if (search.trim()) {
    params.set('search', search.trim());
  }
  const queryString = params.toString();
  return request(`/api/services${queryString ? `?${queryString}` : ''}`);
}

export function fetchAnalytics() {
  return request('/api/services/analytics');
}

export function createService(payload) {
  return request('/api/services', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateService(id, data) {
  return request(`/api/services/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export function getServiceLogs(id, limit = 15) {
  const params = new URLSearchParams({ limit: String(limit) });
  return request(`/api/services/${id}/logs?${params}`);
}

export function pingService(id) {
  return request(`/api/services/${id}/ping`, {
    method: 'POST',
  });
}

export function pingAllServices() {
  return request('/api/services/ping-all', {
    method: 'POST',
  });
}

export function diagnoseService(id) {
  return request(`/api/services/${id}/ai-diagnose`, {
    method: 'POST',
  });
}

export function deleteService(id) {
  return request(`/api/services/${id}`, {
    method: 'DELETE',
  });
}
