import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { parseReviewUrl } from '@/services/month-reminder';

/**
 * Opens the review screen when the user taps a month-end reminder, both when the tap
 * launched the app (last response) and while the app is running (listener).
 */
export function useNotificationObserver() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;

    function open(response: Notifications.NotificationResponse | null) {
      if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
      const url = parseReviewUrl(response.notification.request.content.data?.url);
      if (url) router.push(url as `/review/${string}`);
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
