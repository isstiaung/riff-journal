import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../src/constants/theme';
import { syncPendingUploads } from '../src/services/offlineQueue';
import { ensureReminderScheduled } from '../src/services/notifications';

function syncQuietly() {
  syncPendingUploads().catch(() => undefined);
}

export default function RootLayout() {
  useEffect(() => {
    // Upload anything recorded offline: on launch, when the app returns to the foreground,
    // and as soon as the connection comes back.
    syncQuietly();
    ensureReminderScheduled();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncQuietly();
        ensureReminderScheduled();
      }
    });

    let wasOnline: boolean | null = null;
    const unsubscribeNet = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (online && wasOnline === false) syncQuietly();
      wasOnline = online;
    });

    return () => {
      appStateSub.remove();
      unsubscribeNet();
    };
  }, []);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: Colors.background },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="tabs" />
        <Stack.Screen
          name="record"
          options={{
            presentation: 'fullScreenModal',
            animation: 'slide_from_bottom',
          }}
        />
      </Stack>
    </>
  );
}
