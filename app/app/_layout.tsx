import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../src/constants/theme';
import { syncPendingUploads } from '../src/services/offlineQueue';
import { refreshReminders } from '../src/services/notifications';

// Dev builds only. A guarded require (not an import) so release bundles leave out the switch and
// the fixture data entirely.
const DevDataToggle: React.ComponentType | null = __DEV__ ? require('../src/dev/DevDataToggle').default : null;

function syncQuietly() {
  syncPendingUploads().catch(() => undefined);
}

export default function RootLayout() {
  useEffect(() => {
    // Upload anything recorded offline: on launch, when the app returns to the foreground,
    // and as soon as the connection comes back.
    syncQuietly();
    refreshReminders();

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncQuietly();
        refreshReminders();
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
      {DevDataToggle && <DevDataToggle />}
    </>
  );
}
