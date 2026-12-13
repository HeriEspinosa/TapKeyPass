/**
 * Avisos push con `expo-notifications` (sin contenido: solo indican que hay algo en el buzón).
 * Autor: Ing. Heri Espinosa
 *
 * - Pide permiso solo cuando el usuario activa los avisos en Sincronía.
 * - El token de Expo Push requiere el `projectId` de EAS; en desarrollo sin EAS devuelve `null`.
 */

import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { PushRegistrationPort } from '../core/ports.js';

export class ExpoPushRegistrationAdapter implements PushRegistrationPort {
  public async requestPushToken(): Promise<string | null> {
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) {
      return null;
    }
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('mailbox', {
        name: 'TapKeyPass',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const projectId = Constants.easConfig?.projectId;
    if (!projectId) {
      return null;
    }
    try {
      return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    } catch {
      return null;
    }
  }
}

/** Muestra los avisos también con la app abierta y devuelve una función para dejar de escuchar. */
export function listenForMailboxNotifications(onNotice: () => void): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  const received = Notifications.addNotificationReceivedListener(() => onNotice());
  const opened = Notifications.addNotificationResponseReceivedListener(() => onNotice());
  return () => {
    received.remove();
    opened.remove();
  };
}
