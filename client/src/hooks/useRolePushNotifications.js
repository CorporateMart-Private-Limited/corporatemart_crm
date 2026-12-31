import { useEffect, useRef, useState, useCallback } from 'react';
import api from '../lib/api';
import { toast } from '../context/ToastContext';

const POLL_INTERVAL_MS = 180000; // 3 min poll to minimize DB egress
const PUSH_ELIGIBLE_ROLES = ['ACCOUNTS', 'LEGAL', 'OPERATIONS'];

function isOpsManagerUser(user) {
  if (!user || user.role !== 'OPERATIONS') return false;
  const email = (user.email || '').toLowerCase().trim();
  const name = (user.fullName || '').toLowerCase().trim();
  return email === 'ops@corporatemart.com' || name === 'operation manager';
}

function showBrowserNotification(title, body, tag) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const notif = new Notification(title, {
      body,
      tag,
      renotify: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
        window.dispatchEvent(new CustomEvent('app_refresh_all'));
      } catch {}
      notif.close();
    };
  } catch (err) {
    console.warn('[PushNotification] Failed to show OS notification:', err?.message || err);
  }
}

export function useRolePushNotifications(currentUser) {
  const isEligible = Boolean(currentUser && PUSH_ELIGIBLE_ROLES.includes(currentUser.role));

  const [permission, setPermission] = useState(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const seenKeysRef = useRef(new Set());
  const initializedRef = useRef(false);
  const inFlightRef = useRef(false);

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        toast.success('Desktop/Browser push alerts enabled for your queue.', 'Push Notifications Active');
      } else if (result === 'denied') {
        toast.warning('Browser blocked notifications. Allow notifications in site settings to receive OS alerts.', 'Permission Blocked');
      }
      return result;
    } catch {
      return permission;
    }
  }, [permission]);

  useEffect(() => {
    seenKeysRef.current = new Set();
    initializedRef.current = false;

    if (!isEligible) return;

    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermission(Notification.permission);
    }

    const checkQueueUpdates = async () => {
      if (inFlightRef.current) return;
      if (typeof document !== 'undefined' && document.hidden && initializedRef.current) return;
      inFlightRef.current = true;

      try {
        const res = await api.get('/deals/queue-alerts');
        const nextItems = Array.isArray(res.data?.items) ? res.data.items : [];

        const currentKeys = new Set(nextItems.map((item) => item.key));

        if (!initializedRef.current) {
          seenKeysRef.current = currentKeys;
          initializedRef.current = true;
          return;
        }

        const newItems = nextItems.filter((item) => !seenKeysRef.current.has(item.key));
        seenKeysRef.current = currentKeys;

        if (newItems.length > 0) {
          newItems.forEach((item) => {
            showBrowserNotification(item.title, item.body, item.key);
            toast.info(item.body, item.title);
          });
          window.dispatchEvent(new CustomEvent('app_refresh_all'));
        }
      } catch (err) {
        // Silent background poll failure
      } finally {
        inFlightRef.current = false;
      }
    };

    checkQueueUpdates();
    const intervalId = setInterval(checkQueueUpdates, POLL_INTERVAL_MS);

    return () => {
      clearInterval(intervalId);
    };
  }, [isEligible, currentUser?.id, currentUser?.role, currentUser?.email, currentUser?.fullName]);

  return {
    isEligible,
    permission,
    requestPermission,
  };
}
