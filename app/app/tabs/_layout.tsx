import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, FontSize, Fonts } from '../../src/constants/theme';

// The tab bar's colours, used for its labels (screenOptions) and its icons
const ACTIVE = Colors.accent;
const INACTIVE = Colors.textMuted;

type IconName = keyof typeof Ionicons.glyphMap;

// Vector icons tint with the tab colour and keep one size, so switching tabs never nudges the bar.
function tabIcon(name: IconName, focusedName: IconName) {
  return ({ focused }: { focused: boolean }) => (
    <Ionicons name={focused ? focusedName : name} size={24} color={focused ? ACTIVE : INACTIVE} />
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.background,
          borderTopColor: Colors.line,
          borderTopWidth: 1,
          height: 60 + bottomPadding,
          paddingBottom: bottomPadding,
          paddingTop: 8,
        },
        tabBarActiveTintColor: ACTIVE,
        tabBarInactiveTintColor: INACTIVE,
        tabBarLabelStyle: {
          fontSize: FontSize.xs,
          fontFamily: Fonts.bodyBold,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: tabIcon('musical-notes-outline', 'musical-notes'),
        }}
      />
      <Tabs.Screen
        name="timeline"
        options={{
          title: 'Timeline',
          tabBarIcon: tabIcon('list-outline', 'list'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: tabIcon('settings-outline', 'settings'),
        }}
      />
    </Tabs>
  );
}
