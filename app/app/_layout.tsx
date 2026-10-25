import { useEffect } from 'react';
import { AppState } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../src/constants/theme';
import { syncPendingUploads } from '../src/services/offlineQueue';
import { ensureReminderScheduled } from '../src/services/notifications';

export default function RootLayout() {
  useEffect(() => {
    // Upload anything recorded offline, on launch and whenever the app comes back to the foreground.
    syncPendingUploads().catch(() => undefined);
    ensureReminderScheduled();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncPendingUploads().catch(() => undefined);
    });
    return () => sub.remove();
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
