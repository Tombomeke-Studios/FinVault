import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { authFetch } from './api';

type NotificationsModule = typeof import('expo-notifications');

let notificationsModulePromise: Promise<NotificationsModule | null> | null = null;

function isExpoGoClient(): boolean {
  const appOwnership = (Constants as { appOwnership?: string }).appOwnership;
  const executionEnvironment = (Constants as { executionEnvironment?: string }).executionEnvironment;

  return appOwnership === 'expo' || executionEnvironment === 'storeClient';
}

async function getNotificationsModule(): Promise<NotificationsModule | null> {
  if (isExpoGoClient()) {
    return null;
  }

  if (!notificationsModulePromise) {
    notificationsModulePromise = import('expo-notifications')
      .then(module => {
        module.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowAlert: true,
            shouldPlaySound: true,
            shouldSetBadge: true,
            shouldShowBanner: true,
            shouldShowList: true,
          }),
        });

        return module;
      })
      .catch(err => {
        console.warn('[Push] Failed to load expo-notifications:', err);
        return null;
      });
  }

  return notificationsModulePromise;
}

export async function registerForPushNotifications(): Promise<string | null> {
  try {
    const Notifications = await getNotificationsModule();
    if (!Notifications) {
      if (isExpoGoClient()) {
        console.warn('[Push] Remote push notifications are not available in Expo Go. Use an EAS development build or a standalone build instead.');
      }

      return null;
    }

    const existing = await Notifications.getPermissionsAsync();
    let canProceed = (existing as any).status === 'granted' || (existing as any).granted;

    if (!canProceed) {
      const requested = await Notifications.requestPermissionsAsync();
      canProceed = (requested as any).status === 'granted' || (requested as any).granted;
    }

    if (!canProceed) return null;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'FinVault',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) {
      console.warn('[Push] No EAS projectId found — push registration skipped');
      return null;
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    return tokenData.data;
  } catch (err) {
    console.warn('[Push] Registration failed:', err);
    return null;
  }
}

export async function sendTokenToServer(apiUrl: string, authToken: string, pushToken: string) {
  try {
    await authFetch(`${apiUrl}/api/users/push-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({ pushToken }),
    });
  } catch { /* best effort */ }
}

// ── The "Push transaction notifications" switch (#140) ─────────────────────
// It used to be local state that saved nothing and reset on every visit.
// Off removes this account's push token on the server, so nothing is sent;
// on registers it again. The choice is kept on this phone, and sign-in only
// registers a token while it is on.
const PUSH_OFF_KEY = 'finvault.pushOff';

export async function loadPushEnabled(): Promise<boolean> {
  try { return (await SecureStore.getItemAsync(PUSH_OFF_KEY)) !== '1'; } catch { return true; }
}

/** Applies the choice on the server; false when it could not (no permission, offline). */
export async function setPushEnabled(apiUrl: string, authToken: string, enabled: boolean): Promise<boolean> {
  try {
    if (enabled) {
      const pushToken = await registerForPushNotifications();
      if (!pushToken) return false;
      const res = await authFetch(`${apiUrl}/api/users/push-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ pushToken }),
      });
      if (!res.ok) return false;
    } else {
      const res = await authFetch(`${apiUrl}/api/users/push-token`, { method: 'DELETE', headers: { Authorization: `Bearer ${authToken}` } });
      if (!res.ok) return false;
    }
    await SecureStore.setItemAsync(PUSH_OFF_KEY, enabled ? '0' : '1');
    return true;
  } catch {
    return false;
  }
}
