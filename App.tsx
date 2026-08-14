import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

type RootTabParamList = {
  Days: undefined;
  Journal: undefined;
  Moon: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const screens: Record<keyof RootTabParamList, { eyebrow: string; title: string; body: string }> = {
  Days: {
    eyebrow: 'TODAY',
    title: 'Days',
    body: 'Your handoffs will return here when their time comes.',
  },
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

function Screen({ name }: { name: keyof RootTabParamList }) {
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
          <Tab.Screen name="Days">{() => <Screen name="Days" />}</Tab.Screen>
          <Tab.Screen name="Journal">{() => <Screen name="Journal" />}</Tab.Screen>
          <Tab.Screen name="Moon">{() => <Screen name="Moon" />}</Tab.Screen>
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
