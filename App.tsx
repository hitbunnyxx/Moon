import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { type ComponentProps, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type RootTabParamList = { Days: undefined; Journal: undefined; Moon: undefined };
type Handoff = { title: string; note: string; createdAt: string };

const Tab = createBottomTabNavigator<RootTabParamList>();
const HANDOFF_KEY = 'moon.handoffs.current';
const HANDOFF_COMPLETE_KEY = 'moon.handoffs.current.complete';
const LEGACY_COMPLETE_KEY = 'moon.handoffs.dyson-filter.complete';
const INITIAL_HANDOFF: Handoff = {
  title: '戴森滤芯',
  note: '水洗后完全晾干再装回。',
  createdAt: new Date(0).toISOString(),
};

const journalSections = [
  { icon: 'briefcase-outline', tint: '#D8E0D3', title: '财务', detail: '收支记录 · 预算 · 投资 · 资产' },
  { icon: 'dumbbell', tint: '#E3EBED', title: '健身', detail: '训练记录 · 体重 · 体脂 · 目标' },
  { icon: 'tennis-ball', tint: '#E8E4C7', title: '网球', detail: '训练记录 · 比赛 · 成绩 · 统计' },
  { icon: 'heart-pulse', tint: '#F0DAD6', title: '健康管理', detail: '症状记录 · 用药 · 检查 · 就诊' },
  { icon: 'dog', tint: '#EEE2D2', title: '宠物', detail: '健康 · 体重 · 疫苗 · 日常' },
  { icon: 'cards-playing-outline', tint: '#E4E1EF', title: '德州扑克', detail: '比赛记录 · 牌局 · 结果' },
] as const;

function PaperHeader({ title, subtitle, accent, action }: { title: string; subtitle: string; accent?: string; action: 'bell-outline' | 'cog-outline' | 'moon-waning-crescent' }) {
  return (
    <View style={styles.header}>
      <View>
        <View style={styles.titlePaper}>
          <Text style={styles.pageTitle}>{title}</Text>
          <View style={styles.titleTape} />
          <Image resizeMode="contain" source={require('./assets/dried-flower.png')} style={styles.botanical} />
        </View>
        <Text style={styles.subtitle}>{subtitle}<Text style={styles.subtitleAccent}>{accent}</Text></Text>
      </View>
      <View style={styles.headerAction}>
        <MaterialCommunityIcons color="#1D1B18" name={action} size={25} />
      </View>
    </View>
  );
}

function Tape({ color = '#E8C991', rotate = '-5deg' }: { color?: string; rotate?: string }) {
  return <View style={[styles.tape, { backgroundColor: color, transform: [{ rotate }] }]} />;
}

function CalendarTape() {
  return <Image resizeMode="stretch" source={require('./assets/calendar-tape.png')} style={styles.calendarTape} />;
}

function CalendarPaper() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const cells = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const previousMonthDays = new Date(year, month, 0).getDate();
    return Array.from({ length: 42 }, (_, index) => {
      const day = index - firstWeekday + 1;
      if (day < 1) return { day: previousMonthDays + day, muted: true };
      if (day > daysInMonth) return { day: day - daysInMonth, muted: true };
      return { day, muted: false };
    });
  }, [month, year]);

  return (
    <View style={styles.calendarWrap}>
      <ImageBackground imageStyle={styles.paperTexture} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={styles.calendarPaper}>
        <MaterialCommunityIcons color="#777169" name="paperclip" size={34} style={styles.paperclip} />
        <CalendarTape />
        <View style={styles.monthRow}>
          <Text style={styles.monthArrow}>‹</Text>
          <Text style={styles.monthTitle}>{year}年{month + 1}月</Text>
          <Text style={styles.monthArrow}>›</Text>
        </View>
        <View style={styles.weekRow}>
          {['日', '一', '二', '三', '四', '五', '六'].map((day) => (
            <Text key={day} style={styles.weekday}>{day}</Text>
          ))}
        </View>
        <View style={styles.calendarGrid}>
          {cells.map((cell, index) => {
            const selected = !cell.muted && cell.day === today;
            return (
              <View key={`${cell.day}-${index}`} style={styles.dayCell}>
                <View style={[styles.dayCircle, selected && styles.dayCircleSelected]}>
                  <Text style={[styles.dayNumber, cell.muted && styles.dayMuted, selected && styles.dayNumberSelected]}>{cell.day}</Text>
                </View>
                {!cell.muted && cell.day % 4 === 0 ? <View style={[styles.dayDot, { backgroundColor: ['#D89B78', '#7BA178', '#7EAAB7'][cell.day % 3] }]} /> : null}
              </View>
            );
          })}
        </View>
        <View style={styles.calendarBottomSpace} />
      </ImageBackground>
    </View>
  );
}

function SectionTitle({ title, count, trailing }: { title: string; count?: number; trailing?: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {count !== undefined ? <Text style={styles.countPatch}>{count}</Text> : null}
      <View style={styles.sectionRule} />
      {trailing ? <Text style={styles.sectionTrailing}>{trailing}</Text> : null}
    </View>
  );
}

function DaysScreen({
  handoff,
  isComplete,
  onComplete,
  onWriteAnother,
}: {
  handoff: Handoff | null;
  isComplete: boolean;
  onComplete: () => Promise<void>;
  onWriteAnother: () => void;
}) {
  const [reminderStatus, setReminderStatus] = useState<'idle' | 'scheduled'>('idle');

  async function scheduleReminder() {
    if (!handoff) return;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('handoffs', {
        name: 'Handoff reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const currentPermissions = await Notifications.getPermissionsAsync();
    const permissions = currentPermissions.granted ? currentPermissions : await Notifications.requestPermissionsAsync();
    if (!permissions.granted) {
      Alert.alert('Notifications are off', 'Allow notifications in Settings to set a reminder.');
      return;
    }
    await Notifications.scheduleNotificationAsync({
      content: { title: handoff.title, body: handoff.note },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 10,
        channelId: 'handoffs',
      },
    });
    setReminderStatus('scheduled');
  }

  const planItems = [
    handoff && !isComplete
      ? { icon: 'air-filter', title: handoff.title, note: handoff.note, time: reminderStatus === 'scheduled' ? '已提醒' : '10:00', isHandoff: true }
      : { icon: 'dumbbell', title: '健身训练', note: '上半身 · 背部中心', time: '07:30', isHandoff: false },
    { icon: 'pill', title: '维生素 D3', note: '每日早餐后 1 粒', time: '12:30', isHandoff: false },
    { icon: 'glass-wine', title: '与朋友晚餐', note: '意大利餐厅', time: '19:00', isHandoff: false },
  ] as const;

  return (
    <ScrollView contentContainerStyle={styles.page} style={styles.canvas}>
      <PaperHeader accent="意义" action="bell-outline" subtitle="记录每一天，收藏生活的" title="日常" />
      <CalendarPaper />
      <SectionTitle count={3} title="今日计划" trailing="全部计划  ›" />

      <ImageBackground imageStyle={styles.paperTexture} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={styles.taskPaper}>
        {planItems.map((item, index) => (
          <View key={item.title}>
            <View style={styles.taskRow}>
              <View style={styles.taskIconPatch}>
                <MaterialCommunityIcons color="#24211D" name={item.icon as ComponentProps<typeof MaterialCommunityIcons>['name']} size={25} />
              </View>
              <View style={styles.taskCopy}>
                <Text style={styles.taskTitle}>{item.title}</Text>
                <Text numberOfLines={1} style={styles.taskNote}>{item.note}</Text>
              </View>
              <Pressable disabled={!item.isHandoff || reminderStatus === 'scheduled'} onPress={item.isHandoff ? scheduleReminder : undefined}>
                <Text style={styles.taskTime}>{item.time}</Text>
              </Pressable>
              <Pressable accessibilityLabel={item.isHandoff ? 'Complete handoff' : undefined} disabled={!item.isHandoff} onPress={item.isHandoff ? onComplete : undefined} style={styles.completeCircle} />
            </View>
            {index < planItems.length - 1 ? <View style={styles.taskDivider} /> : null}
          </View>
        ))}
      </ImageBackground>

    </ScrollView>
  );
}

function JournalScreen() {
  return (
    <ScrollView contentContainerStyle={styles.page} style={styles.canvas}>
      <PaperHeader action="cog-outline" subtitle="记录生活的各个侧面" title="记录" />
      <View style={styles.journalTape}><Tape color="#ECAFA0" rotate="8deg" /></View>
      {journalSections.map((section, index) => (
        <ImageBackground imageStyle={styles.paperTexture} key={section.title} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={[styles.journalCard, { transform: [{ rotate: index % 2 ? '0.2deg' : '-0.2deg' }] }]}>
          <View style={[styles.journalIconPatch, { backgroundColor: section.tint }]}>
            <MaterialCommunityIcons color="#24211D" name={section.icon} size={28} />
          </View>
          <View style={styles.journalCopy}>
            <Text style={styles.journalTitle}>{section.title}</Text>
            <Text style={styles.journalDetail}>{section.detail}</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </ImageBackground>
      ))}
      <Text style={styles.cornerDoodle}>⌁</Text>
    </ScrollView>
  );
}

function MoonScreen({ onCreate }: { onCreate: (handoff: Handoff) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function saveHandoff() {
    const cleanTitle = title.trim();
    const cleanNote = note.trim();
    if (!cleanTitle || !cleanNote) {
      Alert.alert('请写完整', '加上标题，以及未来的你需要知道的内容。');
      return;
    }
    setIsSaving(true);
    try {
      await onCreate({ title: cleanTitle, note: cleanNote, createdAt: new Date().toISOString() });
      setTitle('');
      setNote('');
    } catch {
      Alert.alert('没有保存成功', '内容还留在这里，请再试一次。');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.canvas}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <PaperHeader action="moon-waning-crescent" subtitle="把此刻，交给未来的自己" title="月亮" />
        <View style={styles.moonIntroPaper}>
          <Tape color="#D9C08D" rotate="-7deg" />
          <Text style={styles.moonIntroMark}>“</Text>
          <Text style={styles.moonIntro}>有什么事情，之后的你需要知道？</Text>
          <Text style={styles.moonIntroDoodle}>〰  ✦</Text>
        </View>

        <ImageBackground imageStyle={styles.paperTexture} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={styles.formPaper}>
          <Text style={styles.formLabel}>便签标题</Text>
          <TextInput
            accessibilityLabel="Handoff title"
            maxLength={60}
            onChangeText={setTitle}
            placeholder="例如：戴森滤芯"
            placeholderTextColor="#9A958D"
            style={styles.formTitleInput}
            value={title}
          />
          <View style={styles.formRule} />
          <Text style={styles.formLabel}>留给未来的细节</Text>
          <TextInput
            accessibilityLabel="Handoff note"
            maxLength={240}
            multiline
            onChangeText={setNote}
            placeholder="到时候，什么信息最重要？"
            placeholderTextColor="#9A958D"
            style={styles.formNoteInput}
            textAlignVertical="top"
            value={note}
          />
          <Text style={styles.formDoodle}>⌁</Text>
        </ImageBackground>

        <Pressable disabled={isSaving} onPress={saveHandoff} style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}>
          <Text style={styles.saveButtonText}>{isSaving ? '正在保存…' : '送到 Days'}</Text>
          <Text style={styles.saveButtonIcon}>→</Text>
        </Pressable>
        <Text style={styles.localHint}>目前只保存在这台手机上</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function App() {
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [isComplete, setIsComplete] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(HANDOFF_KEY),
      AsyncStorage.getItem(HANDOFF_COMPLETE_KEY),
      AsyncStorage.getItem(LEGACY_COMPLETE_KEY),
    ])
      .then(([savedHandoff, savedComplete, legacyComplete]) => {
        setHandoff(savedHandoff ? JSON.parse(savedHandoff) : INITIAL_HANDOFF);
        setIsComplete(savedComplete === 'true' || (!savedComplete && legacyComplete === 'true'));
      })
      .catch(() => {
        setHandoff(INITIAL_HANDOFF);
        setIsComplete(false);
      })
      .finally(() => setIsLoaded(true));
  }, []);

  async function completeHandoff() {
    setIsComplete(true);
    try {
      await AsyncStorage.setItem(HANDOFF_COMPLETE_KEY, 'true');
    } catch {
      setIsComplete(false);
      Alert.alert('没有保存成功', '请再点一次完成。');
    }
  }

  if (!isLoaded) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}><Text style={styles.loadingMoon}>☾</Text></View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <StatusBar style="dark" />
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: '#B52323',
            tabBarInactiveTintColor: '#66615A',
            tabBarIcon: ({ color }) => (
              <MaterialCommunityIcons
                color={color}
                name={route.name === 'Days' ? 'calendar-month-outline' : route.name === 'Journal' ? 'notebook-outline' : 'moon-waning-crescent'}
                size={25}
              />
            ),
            tabBarLabelStyle: styles.tabLabel,
            tabBarStyle: styles.tabBar,
            tabBarItemStyle: styles.tabItem,
          })}
        >
          <Tab.Screen name="Days">
            {({ navigation }) => (
              <DaysScreen handoff={handoff} isComplete={isComplete} onComplete={completeHandoff} onWriteAnother={() => navigation.navigate('Moon')} />
            )}
          </Tab.Screen>
          <Tab.Screen name="Journal" component={JournalScreen} />
          <Tab.Screen name="Moon">
            {({ navigation }) => (
              <MoonScreen
                onCreate={async (newHandoff) => {
                  await AsyncStorage.multiSet([[HANDOFF_KEY, JSON.stringify(newHandoff)], [HANDOFF_COMPLETE_KEY, 'false']]);
                  setHandoff(newHandoff);
                  setIsComplete(false);
                  navigation.navigate('Days');
                }}
              />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: '#FAF7F0' },
  page: { flexGrow: 1, paddingHorizontal: 22, paddingBottom: 126, paddingTop: 70 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FAF7F0' },
  loadingMoon: { color: '#28241F', fontFamily: 'serif', fontSize: 48 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 22 },
  titlePaper: { alignSelf: 'flex-start', paddingVertical: 1 },
  pageTitle: { color: '#171512', fontFamily: 'serif', fontSize: 33, lineHeight: 42 },
  titleTape: { position: 'absolute', right: -24, bottom: -2, width: 30, height: 14, backgroundColor: 'rgba(220,183,122,0.5)', transform: [{ rotate: '14deg' }] },
  botanical: { position: 'absolute', right: -42, top: -9, width: 31, height: 55, transform: [{ rotate: '-9deg' }] },
  subtitle: { color: '#292621', fontSize: 14, fontWeight: '600', marginTop: 10 },
  subtitleAccent: { color: '#B52323' },
  headerAction: { width: 39, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  tape: { position: 'absolute', right: 52, top: -9, width: 68, height: 23, opacity: 0.68 },
  calendarTape: { position: 'absolute', right: 48, top: 12, width: 76, height: 30, opacity: 0.94, transform: [{ rotate: '8deg' }] },
  calendarWrap: { marginBottom: 18, marginHorizontal: -42, marginTop: -30 },
  paperTexture: { opacity: 0.72 },
  calendarPaper: { paddingHorizontal: 52, paddingBottom: 25, paddingTop: 51, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 5, elevation: 2 },
  paperclip: { position: 'absolute', left: 50, top: 45, transform: [{ rotate: '-18deg' }] },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 15 },
  monthArrow: { color: '#B7B0A7', fontSize: 27, paddingHorizontal: 13 },
  monthTitle: { color: '#B52323', fontSize: 17, fontWeight: '800' },
  weekRow: { flexDirection: 'row' },
  weekday: { width: '14.285%', color: '#2F2B26', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 9 },
  calendarBottomSpace: { height: 22 },
  dayCell: { width: '14.285%', height: 30, alignItems: 'center' },
  dayCircle: { width: 29, height: 29, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayCircleSelected: { backgroundColor: '#B52323' },
  dayNumber: { color: '#28241F', fontSize: 14, fontWeight: '600' },
  dayNumberSelected: { color: '#FFFFFF' },
  dayMuted: { color: '#AAA59D' },
  dayDot: { position: 'absolute', bottom: 0, width: 4, height: 4, borderRadius: 2 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 5 },
  sectionTitle: { color: '#24211D', fontSize: 17, fontWeight: '900' },
  countPatch: { minWidth: 30, backgroundColor: '#B52323', borderRadius: 999, color: '#FFFFFF', fontSize: 12, fontWeight: '900', marginLeft: 10, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 3, textAlign: 'center' },
  sectionRule: { flex: 1 },
  sectionTrailing: { color: '#9A948C', fontSize: 12 },
  taskPaper: { marginBottom: 16, marginHorizontal: -42, marginTop: -4, paddingHorizontal: 53, paddingBottom: 15, paddingTop: 28, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
  taskRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center' },
  taskIconPatch: { width: 41, height: 41, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF0ED' },
  taskCopy: { flex: 1, paddingHorizontal: 12 },
  taskTitle: { color: '#201D19', fontSize: 14, fontWeight: '900' },
  taskNote: { color: '#6C675F', fontSize: 11, lineHeight: 16, marginTop: 2 },
  taskTime: { color: '#3F3A34', fontSize: 12, fontWeight: '700', paddingRight: 11 },
  completeCircle: { width: 27, height: 27, borderRadius: 14, borderColor: '#C7AA7A', borderWidth: 1.5 },
  taskDivider: { height: 1, backgroundColor: '#DDD5CA', marginLeft: 52 },
  reminderRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingLeft: 7 },
  reminderIcon: { color: '#AD8B59', fontSize: 18 },
  reminderText: { flex: 1, color: '#5B554E', fontSize: 13, fontWeight: '700', paddingLeft: 15 },
  emptyTask: { minHeight: 78, flexDirection: 'row', alignItems: 'center' },
  emptyTaskIcon: { width: 48, color: '#71906B', fontSize: 27, textAlign: 'center' },
  chevron: { color: '#27231F', fontFamily: 'serif', fontSize: 28, paddingHorizontal: 8 },
  journalTape: { height: 10, zIndex: 2 },
  journalCard: { minHeight: 102, flexDirection: 'row', alignItems: 'center', marginBottom: 5, marginHorizontal: -42, paddingHorizontal: 54, paddingVertical: 13, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 4, elevation: 1 },
  journalIconPatch: { width: 53, height: 53, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  journalIcon: { color: '#24211D', fontSize: 24, fontWeight: '800' },
  journalCopy: { flex: 1, paddingHorizontal: 17 },
  journalTitle: { color: '#1F1C18', fontSize: 17, fontWeight: '900' },
  journalDetail: { color: '#777169', fontSize: 12, lineHeight: 18, marginTop: 6 },
  cornerDoodle: { alignSelf: 'flex-end', color: '#302B25', fontFamily: 'serif', fontSize: 40, marginTop: -11, transform: [{ rotate: '-20deg' }] },
  moonIntroPaper: { backgroundColor: '#EDE3D1', marginBottom: 20, paddingHorizontal: 25, paddingBottom: 22, paddingTop: 28, transform: [{ rotate: '-0.8deg' }] },
  moonIntroMark: { color: '#B88E55', fontFamily: 'serif', fontSize: 42, lineHeight: 35 },
  moonIntro: { color: '#2D2924', fontFamily: 'serif', fontSize: 21, lineHeight: 31 },
  moonIntroDoodle: { alignSelf: 'flex-end', color: '#A67666', fontSize: 15, letterSpacing: 3, marginTop: 12 },
  formPaper: { minHeight: 380, paddingHorizontal: 36, paddingBottom: 38, paddingTop: 39, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 4, elevation: 3, transform: [{ rotate: '0.4deg' }] },
  formLabel: { color: '#5F574C', fontSize: 12, fontWeight: '900', letterSpacing: 1.1, marginBottom: 6 },
  formTitleInput: { color: '#211E1A', fontFamily: 'serif', fontSize: 23, lineHeight: 33, paddingHorizontal: 0, paddingVertical: 9 },
  formRule: { height: 1, backgroundColor: '#D8D0C5', marginBottom: 22 },
  formNoteInput: { color: '#3D3832', fontSize: 16, lineHeight: 25, minHeight: 145, paddingHorizontal: 0, paddingTop: 9 },
  formDoodle: { position: 'absolute', right: 19, bottom: 13, color: '#B38A61', fontFamily: 'serif', fontSize: 28, transform: [{ rotate: '-20deg' }] },
  saveButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#E7C48B', borderRadius: 5, marginHorizontal: 8, marginTop: 19, paddingHorizontal: 20, paddingVertical: 15, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 3, elevation: 2 },
  saveButtonText: { color: '#25211C', fontSize: 15, fontWeight: '900' },
  saveButtonIcon: { color: '#25211C', fontSize: 21 },
  localHint: { color: '#8C857A', fontSize: 11, marginTop: 11, textAlign: 'center' },
  pressed: { opacity: 0.68 },
  tabBar: { position: 'absolute', left: '8%', width: '84%', bottom: 16, backgroundColor: '#FFFDF8', borderTopColor: 'transparent', borderRadius: 38, height: 74, paddingBottom: 8, paddingTop: 7, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.14, shadowRadius: 14, elevation: 10 },
  tabItem: { marginHorizontal: 5 },
  tabLabel: { fontSize: 11, fontWeight: '800' },
});
