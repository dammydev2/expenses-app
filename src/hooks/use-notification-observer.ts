import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { DAILY_REMINDER_URL } from '@/services/daily-reminder';
import { parseReviewUrl } from '@/services/month-reminder';

/** Only these screens can be opened from a notification; any other URL is ignored. */
function notificationTarget(value: unknown): string | null {
  if (value === DAILY_REMINDER_URL) return DAILY_REMINDER_URL;
  return parseReviewUrl(value);
}

/**
 * Opens the right screen when the user taps a reminder (month-end → review, daily → add
 * expense), both when the tap launched the app (last response) and while it's running.
 */
export function useNotificationObserver() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;

    function open(response: Notifications.NotificationResponse | null) {
      if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const url = notificationTarget(response.notification.request.content.data?.url);
      if (url) router.push(url as '/expense/new' | `/review/${string}`);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    }

    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (active) open(response);
    });
    const subscription = Notifications.addNotificationResponseReceivedListener(open);

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
}
