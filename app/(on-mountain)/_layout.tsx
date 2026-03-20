import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

type IoniconsName = React.ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IoniconsName) {
  return ({ color, size }: { color: string; size: number }) => (
    <Ionicons name={name} size={size} color={color} />
  );
}

export default function OnMountainLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#7EB6D9',
        tabBarInactiveTintColor: '#636E72',
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#F0F2F5',
          borderTopWidth: 1,
        },
      }}
    >
      <Tabs.Screen
        name="grid"
        options={{ title: 'Grid', tabBarIcon: tabIcon('grid-outline') }}
      />
      <Tabs.Screen
        name="upcoming"
        options={{ title: 'Upcoming', tabBarIcon: tabIcon('calendar-outline') }}
      />
      <Tabs.Screen
        name="inbox"
        options={{ title: 'Inbox', tabBarIcon: tabIcon('chatbubble-outline') }}
      />
      <Tabs.Screen
        name="my-profile"
        options={{ title: 'My Profile', tabBarIcon: tabIcon('person-outline') }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: tabIcon('settings-outline') }}
      />
    </Tabs>
  );
}
