import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type RootTabParamList = {
  Days: undefined;
  Journal: undefined;
  Moon: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();
const HANDOFF_COMPLETE_KEY = 'moon.handoffs.dyson-filter.complete';

const screens: Record<'Journal' | 'Moon', { eyebrow: string; title: string; body: string }> = {
  Journal: {
    eyebrow: 'YOUR LIFE, OVER TIME',
    title: 'Journal',
    body: 'Finance, tennis, health, pets, and memories will live here.',
  },
  Moon: {
    eyebrow: 'A QUIET PLACE TO BEGIN',
    title: 'Moon',
    body: 'Tell Moon what future-you should know. For now, she is listening.',
  },
};

function DaysScreen() {
  const [isComplete, setIsComplete] = useState<boolean | null>(null);
  const [reminderStatus, setReminderStatus] = useState<'idle' | 'scheduled'>('idle');

  useEffect(() => {
    AsyncStorage.getItem(HANDOFF_COMPLETE_KEY)
      .then((value) => setIsComplete(value === 'true'))
      .catch(() => setIsComplete(false));
  }, []);

  async function completeHandoff() {
    setIsComplete(true);

    try {
      await AsyncStorage.setItem(HANDOFF_COMPLETE_KEY, 'true');
    } catch {
      setIsComplete(false);
      Alert.alert('Could not save', 'Please try completing this handoff again.');
    }
  }

  async function scheduleReminder() {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('handoffs', {
        name: 'Handoff reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }

    const currentPermissions = await Notifications.getPermissionsAsync();
    const permissions = currentPermissions.granted
      ? currentPermissions
      : await Notifications.requestPermissionsAsync();

    if (!permissions.granted) {
      Alert.alert('Notifications are off', 'Allow notifications in Settings to test this reminder.');
      return;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: '戴森滤芯',
        body: '水洗后完全晾干再装回。',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 10,
        channelId: 'handoffs',
      },
    });

    setReminderStatus('scheduled');
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.moonmark}>☾</Text>
      <Text style={styles.eyebrow}>TODAY</Text>
      <Text style={styles.title}>Days</Text>

      {isComplete === null ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyBody}>Loading today…</Text>
        </View>
      ) : isComplete ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Nothing waiting.</Text>
          <Text style={styles.emptyBody}>Today is clear.</Text>
        </View>
      ) : (
        <View style={styles.handoffCard}>
          <Text style={styles.handoffLabel}>HANDOFF</Text>
          <Text style={styles.handoffTitle}>戴森滤芯</Text>
          <Text style={styles.handoffBody}>水洗后完全晾干再装回。</Text>
          <Pressable
            accessibilityRole="button"
            disabled={reminderStatus === 'scheduled'}
            onPress={scheduleReminder}
            style={({ pressed }) => [
              styles.reminderButton,
              pressed && styles.reminderButtonPressed,
              reminderStatus === 'scheduled' && styles.reminderButtonScheduled,
            ]}
          >
            <Text style={styles.reminderButtonText}>
              {reminderStatus === 'scheduled' ? 'Reminder set · 10 sec' : 'Remind me in 10 seconds'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={completeHandoff}
            style={({ pressed }) => [styles.completeButton, pressed && styles.completeButtonPressed]}
          >
            <Text style={styles.completeButtonText}>Complete</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function PlaceholderScreen({ name }: { name: 'Journal' | 'Moon' }) {
  const content = screens[name];

  return (
    <View style={styles.screen}>
      <Text style={styles.moonmark}>☾</Text>
      <Text style={styles.eyebrow}>{content.eyebrow}</Text>
      <Text style={styles.title}>{content.title}</Text>
      <Text style={styles.body}>{content.body}</Text>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <StatusBar style="dark" />
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: '#27223a',
            tabBarInactiveTintColor: '#9892a5',
            tabBarLabelStyle: styles.tabLabel,
            tabBarStyle: styles.tabBar,
          }}
        >
          <Tab.Screen name="Days" component={DaysScreen} />
          <Tab.Screen name="Journal">{() => <PlaceholderScreen name="Journal" />}</Tab.Screen>
          <Tab.Screen name="Moon">{() => <PlaceholderScreen name="Moon" />}</Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f7f4ed',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  moonmark: {
    color: '#8f7ab8',
    fontSize: 34,
    marginBottom: 26,
  },
  eyebrow: {
    color: '#8f7ab8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.8,
    marginBottom: 10,
  },
  title: {
    color: '#27223a',
    fontSize: 42,
    fontWeight: '600',
    letterSpacing: -1.4,
  },
  body: {
    color: '#6f687a',
    fontSize: 17,
    lineHeight: 26,
    marginTop: 14,
    maxWidth: 310,
  },
  handoffCard: {
    backgroundColor: '#fffdf8',
    borderColor: '#e8e2d9',
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 32,
    padding: 22,
  },
  handoffLabel: {
    color: '#8f7ab8',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
  },
  handoffTitle: {
    color: '#27223a',
    fontSize: 22,
    fontWeight: '600',
    marginTop: 10,
  },
  handoffBody: {
    color: '#6f687a',
    fontSize: 15,
    lineHeight: 23,
    marginTop: 8,
  },
  reminderButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderColor: '#8f7ab8',
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 20,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  reminderButtonPressed: {
    opacity: 0.64,
  },
  reminderButtonScheduled: {
    borderColor: '#c8bfd9',
  },
  reminderButtonText: {
    color: '#6d598f',
    fontSize: 14,
    fontWeight: '600',
  },
  completeButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#27223a',
    borderRadius: 999,
    marginTop: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  completeButtonPressed: {
    opacity: 0.72,
  },
  completeButtonText: {
    color: '#fffdf8',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyState: {
    borderTopColor: '#dcd5ca',
    borderTopWidth: 1,
    marginTop: 32,
    paddingTop: 24,
  },
  emptyTitle: {
    color: '#27223a',
    fontSize: 18,
    fontWeight: '600',
  },
  emptyBody: {
    color: '#9892a5',
    fontSize: 15,
    marginTop: 6,
  },
  tabBar: {
    backgroundColor: '#fffdf8',
    borderTopColor: '#e8e2d9',
    height: 72,
    paddingBottom: 12,
    paddingTop: 10,
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
});
