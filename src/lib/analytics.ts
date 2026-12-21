import {
  getAnalytics,
  isSupported,
  logEvent,
  setUserId,
  setUserProperties,
  Analytics,
} from 'firebase/analytics';
import { app, resolvedFirebaseConfig } from './firebase';

const measurementId =
  'measurementId' in resolvedFirebaseConfig && typeof resolvedFirebaseConfig.measurementId === 'string'
    ? resolvedFirebaseConfig.measurementId.trim()
    : '';

export const isAnalyticsConfigured = Boolean(measurementId);

let analyticsPromise: Promise<Analytics | null> | null = null;

function getAnalyticsInstance(): Promise<Analytics | null> {
  if (!isAnalyticsConfigured || typeof window === 'undefined') {
    return Promise.resolve(null);
  }
  if (!analyticsPromise) {
    analyticsPromise = isSupported()
      .then((supported) => (supported ? getAnalytics(app) : null))
      .catch(() => null);
  }
  return analyticsPromise;
}

export function trackPageView(screenKey: string, title?: string): void {
  const safePath = `/${screenKey.replace(/^\/+/, '')}`;
  const pageTitle = title || `Digi Prints ERP - ${screenKey}`;
  void getAnalyticsInstance().then((instance) => {
    if (!instance) return;
    logEvent(instance, 'page_view', {
      page_title: pageTitle,
      page_path: safePath,
      page_location: `${window.location.origin}${safePath}`,
    });
  });
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  void getAnalyticsInstance().then((instance) => {
    if (!instance) return;
    logEvent(instance, eventName, params);
  });
}

export function setAnalyticsUser(uid: string | null, role?: string): void {
  void getAnalyticsInstance().then((instance) => {
    if (!instance) return;
    setUserId(instance, uid);
    if (uid && role) {
      setUserProperties(instance, { user_role: role });
    }
  });
}
