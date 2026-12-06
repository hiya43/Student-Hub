import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('sh_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

function isTransientColdStartError(error) {
  if (!error || axios.isCancel(error)) return false;
  const method = (error.config?.method || 'get').toLowerCase();
  // Strictly retry ONLY safe idempotent GET requests — never retry mutations
  if (method !== 'get') return false;
  if (!error.response) return true; // Network timeout / server waking up
  return [502, 503, 504].includes(error.response.status);
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    if (config && isTransientColdStartError(error)) {
      config.__retryCount = config.__retryCount || 0;
      if (config.__retryCount < 2) {
        config.__retryCount += 1;
        await new Promise((r) => setTimeout(r, 2000 * config.__retryCount));
        return api(config);
      }
    }

    if (error.response && error.response.status === 401) {
      const url = error.config?.url || '';
      if (!url.includes('/auth/login') && !url.includes('/auth/admin-login') && !url.includes('/auth/register')) {
        localStorage.removeItem('sh_token');
        localStorage.removeItem('sh_user');
        if (window.location.pathname !== '/') {
          window.location.href = '/';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
