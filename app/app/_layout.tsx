import { useEffect } from 'react';
import { View } from 'react-native';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Colors } from '../src/constants/theme';
import { syncPendingUploads } from '../src/services/offlineQueue';
import { refreshReminders } from '../src/services/notifications';
import ConnectScreen from '../src/components/ConnectScreen';
import { getConnection, loadConnection, onConnectionChange } from '../src/services/connection';
import { connectReducer, initialConnectState } from '../src/state/connectMachine';
import { useMachine } from '../src/state/useMachine';

// Dev builds only. A guarded require (not an import) so release bundles leave out the switch and
// the fixture data entirely.
const DevDataToggle: React.ComponentType | null = __DEV__ ? require('../src/dev/DevDataToggle').default : null;

function syncQuietly() {
  syncPendingUploads().catch(() => undefined);
}

export default function RootLayout() {
  // Which journal this phone records into (entered on the phone; nothing is built into the APK).
  const [connection, send] = useMachine(connectReducer, initialConnectState);
  const connected = connection.kind === 'connected';

  useEffect(() => {
    loadConnection().then((c) => send({ type: 'LOADED', url: c?.url ?? null }));
    // Settings → Change journal clears it.
    return onConnectionChange(() => {
      if (!getConnection()) send({ type: 'DISCONNECT' });
    });
  }, [send]);

  useEffect(() => {
    if (!connected) return;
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
  }, [connected]);

  if (connection.kind !== 'connected') {
    return (
      <>
        <StatusBar style="light" />
        {connection.kind === 'setup' ? (
          <ConnectScreen state={connection} send={send} />
        ) : (
          <View style={{ flex: 1, backgroundColor: Colors.background }} />
        )}
      </>
    );
  }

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
