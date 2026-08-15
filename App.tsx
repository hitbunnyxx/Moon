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
  Keyboard,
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

const moonPrompts = [
  { icon: 'briefcase-outline', tint: '#D8E0D3', title: '我的生活费还剩多少钱？', detail: '更新生活费余额，帮我看节奏' },
  { icon: 'tennis-ball', tint: '#E3EBED', title: '本周网球打了几次？', detail: '查看打卡记录和热力图' },
  { icon: 'heart-pulse', tint: '#F0DAD6', title: '我有哪些体检或复查需要安排？', detail: '查看医疗计划和提醒' },
  { icon: 'dog', tint: '#EEE2D2', title: '葡萄和漆漆下次驱虫是什么时候？', detail: '查看宠物护理计划' },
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

function DaysTabIcon({ color }: { color: string }) {
  return <Image resizeMode="contain" source={require('./assets/days-tab.png')} style={[styles.customTabImage, { tintColor: color }]} />;
}

function JournalTabIcon({ color }: { color: string }) {
  return <Image resizeMode="contain" source={require('./assets/journal-tab.png')} style={[styles.customTabImage, { tintColor: color }]} />;
}

function MoonTabIcon({ color }: { color: string }) {
  return <Image resizeMode="contain" source={require('./assets/moon-tab.png')} style={[styles.customTabImage, { tintColor: color }]} />;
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
    <ScrollView contentContainerStyle={styles.journalPage} showsVerticalScrollIndicator={false} style={styles.canvas}>
      <View style={styles.journalHero}>
        <View style={styles.journalTitleRow}>
          <Text style={styles.journalPageTitle}>Journal</Text>
          <Image resizeMode="contain" source={require('./assets/journal-tab.png')} style={styles.journalTitleIcon} />
        </View>
        <Text style={styles.journalSubtitle}>记录生活，沉淀值得的瞬间。</Text>
        <View style={styles.journalUnderlineOne} /><View style={styles.journalUnderlineKink} /><View style={styles.journalUnderlineTwo} /><View style={styles.journalUnderlineTail} />
      </View>

      <View style={styles.journalMosaic}>
        <View style={styles.journalGridRow}>
        <View style={[styles.journalFeatureCard, styles.journalGridCard]}>
          <View style={styles.journalCardLabelRow}><Text style={styles.journalNumber}>01</Text><Text style={styles.journalScript}>finance</Text></View>
          <Text style={styles.journalFeatureTitle}>财务记录  →</Text>
          <Text style={[styles.journalFeatureBody, styles.financeFeatureBody]}>· 月度快照 / 资金计划{`\n`}· 目标追踪 / 资产全景{`\n`}· 收支回顾 / 年度 KPI</Text>
          <View style={styles.financeIllustration}><Image resizeMode="contain" source={require('./assets/finance-illustration.png')} style={styles.financeIllustrationImage} /></View>
          <View style={[styles.cardTapeScrap, styles.financeTape]} />
        </View>
        <View style={[styles.journalFeatureCard, styles.journalGridCard]}>
          <View style={styles.journalCardLabelRow}><Text style={styles.journalNumber}>02</Text><Text style={styles.journalScript}>tennis</Text></View>
          <Text style={styles.journalFeatureTitle}>网球记录  →</Text>
          <Text style={[styles.journalFeatureBody, styles.illustratedFeatureBody]}>打卡热力图{`\n`}场次统计{`\n`}成长轨迹</Text>
          <View style={styles.tennisIllustration}>
            <Image resizeMode="contain" source={require('./assets/tennis-illustration.png')} style={styles.tennisIllustrationImage} />
          </View>
          <View style={[styles.cardTapeScrap, styles.tennisTape]} />
        </View>
        </View>
        <View style={styles.journalGridRow}>
        <View style={[styles.journalFeatureCard, styles.journalGridCard]}>
          <View style={styles.journalCardLabelRow}><Text style={styles.journalNumber}>03</Text><Text style={styles.journalScript}>gym</Text></View>
          <Text style={styles.journalFeatureTitle}>健身记录  →</Text>
          <Text style={[styles.journalFeatureBody, styles.illustratedFeatureBody]}>身体数据{`\n`}训练记录{`\n`}目标进度</Text>
          <View style={styles.gymIllustration}><Image resizeMode="contain" source={require('./assets/gym-illustration.png')} style={styles.gymIllustrationImage} /></View>
          <View style={[styles.cardTapeScrap, styles.gymTape]} />
        </View>
        <View style={[styles.journalFeatureCard, styles.journalGridCard]}>
          <View style={styles.journalCardLabelRow}><Text style={styles.journalNumber}>04</Text><Text style={styles.journalScript}>medical</Text></View>
          <Text style={styles.journalFeatureTitle}>医疗健康  →</Text>
          <Text style={[styles.journalFeatureBody, styles.illustratedFeatureBody]}>体检复查{`\n`}医疗事件{`\n`}用药记录</Text>
          <View style={styles.medicalIllustration}><Image resizeMode="contain" source={require('./assets/medical-illustration.png')} style={styles.medicalIllustrationImage} /></View>
          <View style={[styles.cardTapeScrap, styles.medicalTape]} />
        </View>
        </View>
      </View>

      <View style={styles.journalSectionHeading}><MaterialCommunityIcons color="#24211D" name="home-outline" size={27} /><Text style={styles.journalSectionTitle}>家庭生活</Text><View style={styles.journalSectionRule} /><Text style={styles.journalSectionMore}>查看更多  ›</Text></View>
      <View style={styles.journalRecordRow}>
        <View style={[styles.journalRecordIcon, { backgroundColor: '#F2E8DC' }]}><MaterialCommunityIcons color="#302B25" name="dog-side" size={30} /></View>
        <View style={styles.journalRecordCopy}><Text style={styles.journalRecordTitle}>宠物记录  ♡</Text><Text style={styles.journalRecordDetail}>葡萄 & 漆漆的成长日常</Text></View>
        <View style={styles.journalRecordMeta}><Text style={styles.journalRecordDetail}>驱虫 / 洗澡 / 体检</Text><Text style={styles.journalRecordDetail}>下次：8月1日（外驱）</Text></View><Text style={styles.journalRecordChevron}>›</Text>
      </View>
      <View style={styles.journalSectionHeading}><MaterialCommunityIcons color="#24211D" name="star-outline" size={28} /><Text style={styles.journalSectionTitle}>其他记录</Text><View style={styles.journalSectionRule} /><Text style={styles.journalSectionMore}>查看更多  ›</Text></View>
      <View style={styles.journalRecordRow}>
        <Image resizeMode="stretch" source={require('./assets/calendar-tape.png')} style={styles.pokerTape} />
        <View style={[styles.journalRecordIcon, { backgroundColor: '#F0E5D8' }]}><MaterialCommunityIcons color="#302B25" name="cards-spade-outline" size={32} /></View>
        <View style={styles.journalRecordCopy}><Text style={styles.journalRecordTitle}>德州扑克  <Text style={styles.journalRecording}>记录中</Text></Text><Text style={styles.journalRecordDetail}>每场结果 · 收益统计</Text></View>
        <View style={styles.journalRecordMeta}><Text style={styles.journalRecordDetail}>最近一场：+609 元</Text><Text style={styles.journalRecordDetail}>最近半年：+2,843 元</Text></View><Text style={styles.journalRecordChevron}>›</Text>
      </View>
      <Pressable style={({ pressed }) => [styles.addJournalRecord, pressed && styles.pressed]}><View style={styles.addJournalCircle}><Text style={styles.addJournalPlus}>＋</Text></View><View><Text style={styles.addJournalTitle}>添加新记录</Text><Text style={styles.addJournalDetail}>记录更多生活瞬间</Text></View></Pressable>
    </ScrollView>
  );
}

function MoonAvatar() {
  return (
    <View style={styles.moonAvatar}>
      <Image resizeMode="contain" source={require('./assets/moon-tab.png')} style={styles.moonAvatarIcon} />
    </View>
  );
}

function MoonComposer({ isKeyboardVisible, message, onChangeMessage, onSend }: { isKeyboardVisible: boolean; message: string; onChangeMessage: (value: string) => void; onSend: () => void }) {
  return (
    <View style={[styles.moonComposer, isKeyboardVisible && styles.moonComposerKeyboard]}>
      <MaterialCommunityIcons color="#8B867F" name="paperclip" size={22} />
      <TextInput
        accessibilityLabel="和 Moon 聊聊"
        maxLength={240}
        onChangeText={onChangeMessage}
        onSubmitEditing={onSend}
        placeholder="和 Moon 聊聊…"
        placeholderTextColor="#AAA49C"
        returnKeyType="send"
        style={styles.moonComposerInput}
        value={message}
      />
      <Pressable accessibilityLabel="发送" onPress={onSend} style={({ pressed }) => [styles.moonSendButton, pressed && styles.pressed]}>
        <MaterialCommunityIcons color="#FFFFFF" name="arrow-up" size={21} />
      </Pressable>
    </View>
  );
}

function MoonConversation({ isKeyboardVisible, message, onBack, onChangeMessage, onSend }: { isKeyboardVisible: boolean; message: string; onBack: () => void; onChangeMessage: (value: string) => void; onSend: () => void }) {
  return (
    <View style={styles.canvas}>
      <View style={styles.conversationHeader}>
        <Pressable accessibilityLabel="返回 Moon 首页" hitSlop={12} onPress={onBack} style={styles.conversationHeaderButton}>
          <Image resizeMode="contain" source={require('./assets/back-icon.png')} style={styles.conversationBackIcon} />
        </Pressable>
        <Text style={styles.conversationTitle}>Moon</Text>
        <View style={styles.conversationHeaderSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.conversationPage} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.assistantMessageRow}>
          <MoonAvatar />
          <View style={styles.assistantColumn}>
            <View style={styles.assistantBubble}>
              <Text style={styles.chatText}>晚上好，Joann 🌙</Text>
              <Text style={styles.chatText}>今天想聊点什么？或者需要我帮你做{`\n`}记录点什么？</Text>
            </View>
            <Text style={styles.assistantTime}>20:30</Text>
          </View>
        </View>

        <View style={styles.userMessageRow}>
          <View style={styles.userBubble}><Text style={styles.chatText}>我的生活费还剩多少钱？</Text></View>
          <View style={styles.userMeta}><Text style={styles.userTime}>20:31</Text><Text style={styles.readCheck}>✓✓</Text></View>
        </View>

        <View style={styles.assistantMessageRow}>
          <MoonAvatar />
          <View style={styles.assistantColumn}>
            <View style={styles.assistantBubble}>
              <Text style={styles.chatText}>你本月的生活费还剩 ¥4,200。按现在的节奏，接下来可以放心使用，不过我会继续帮你留意大额支出。</Text>
            </View>
            <Text style={styles.assistantTime}>20:31</Text>
          </View>
        </View>

        <View style={styles.userMessageRow}>
          <View style={styles.userBubble}><Text style={styles.chatText}>帮我看看最近一周的网球打卡</Text></View>
          <View style={styles.userMeta}><Text style={styles.userTime}>20:32</Text><Text style={styles.readCheck}>✓✓</Text></View>
        </View>

        <View style={styles.assistantMessageRow}>
          <MoonAvatar />
          <View style={styles.assistantColumn}>
            <View style={styles.assistantBubble}>
              <Text style={styles.chatText}>最近一周你打了 3 次网球，分别是周一、周三和周五。节奏很稳定，记得给肩膀留一天恢复时间。</Text>
            </View>
            <Text style={styles.assistantTime}>20:32</Text>
          </View>
        </View>
      </ScrollView>

      <MoonComposer isKeyboardVisible={isKeyboardVisible} message={message} onChangeMessage={onChangeMessage} onSend={onSend} />
    </View>
  );
}

function MoonScreen() {
  const [message, setMessage] = useState('');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isConversationOpen, setIsConversationOpen] = useState(false);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setIsKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  function sendMessage() {
    if (!message.trim()) return;
    setIsConversationOpen(true);
    setMessage('');
  }

  function openPrompt(_prompt: string) {
    setMessage('');
    setIsConversationOpen(true);
    Keyboard.dismiss();
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.canvas}>
      {isConversationOpen ? (
        <MoonConversation
          isKeyboardVisible={isKeyboardVisible}
          message={message}
          onBack={() => setIsConversationOpen(false)}
          onChangeMessage={setMessage}
          onSend={sendMessage}
        />
      ) : (
        <>
      <ScrollView contentContainerStyle={styles.moonPage} keyboardShouldPersistTaps="handled" style={styles.canvas}>
        <View style={styles.moonHeader}>
          <View>
            <View style={styles.moonTitleRow}>
              <Text style={styles.moonTitle}>Moon</Text>
              <MaterialCommunityIcons color="#B8A78E" name="moon-waning-crescent" size={32} style={styles.moonTitleIcon} />
            </View>
            <Text style={styles.moonSubtitle}>你的专属生活管家，了解一切，守护边界。</Text>
          </View>
          <View style={styles.moonCalendarButton}>
            <MaterialCommunityIcons color="#292621" name="calendar-month-outline" size={25} />
            <View style={styles.moonCalendarDot} />
          </View>
        </View>

        <View style={styles.moonGreetingStack}>
          <ImageBackground imageStyle={styles.paperTexture} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={styles.moonGreetingBackOne} />
          <ImageBackground imageStyle={styles.paperTexture} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={styles.moonGreetingBackTwo} />
          <ImageBackground imageStyle={styles.paperTexture} resizeMode="stretch" source={require('./assets/torn-paper.png')} style={styles.moonGreetingPaper}>
            <CalendarTape />
            <Text style={styles.moonGreetingLead}>晚上好，Joann 🌙</Text>
            <Text style={styles.moonGreetingText}>今天过得怎么样？</Text>
            <Text style={styles.moonGreetingText}>想和我聊点什么，或者记录下{`\n`}重要的瞬间吗？</Text>
            <Image resizeMode="contain" source={require('./assets/dried-flower.png')} style={styles.moonGreetingFlower} />
          </ImageBackground>
        </View>

        <View style={styles.moonPromptHeading}>
          <View style={styles.moonPromptRule} />
          <Text style={styles.moonPromptHeadingText}>你可以试着问我</Text>
          <View style={styles.moonPromptRule} />
        </View>

        <View style={styles.moonPromptList}>
          {moonPrompts.map((prompt) => (
            <Pressable key={prompt.title} onPress={() => openPrompt(prompt.title)} style={({ pressed }) => [styles.moonPromptRow, pressed && styles.pressed]}>
              <View style={[styles.moonPromptIcon, { backgroundColor: prompt.tint }]}>
                <MaterialCommunityIcons color="#28241F" name={prompt.icon} size={24} />
              </View>
              <View style={styles.moonPromptCopy}>
                <Text style={styles.moonPromptTitle}>{prompt.title}</Text>
                <Text style={styles.moonPromptDetail}>{prompt.detail}</Text>
              </View>
              <Text style={styles.moonPromptChevron}>›</Text>
            </Pressable>
          ))}
        </View>
        <Image resizeMode="contain" source={require('./assets/dried-flower.png')} style={styles.moonCornerFlower} />
      </ScrollView>

      <MoonComposer isKeyboardVisible={isKeyboardVisible} message={message} onChangeMessage={setMessage} onSend={sendMessage} />
        </>
      )}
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
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrap}>
                {route.name === 'Days' ? <DaysTabIcon color={color} /> : null}
                {route.name === 'Journal' ? <JournalTabIcon color={color} /> : null}
                {route.name === 'Moon' ? <MoonTabIcon color={color} /> : null}
                {focused ? <View style={styles.tabActiveDot} /> : null}
              </View>
            ),
            tabBarButton: ({ ref: _ref, ...props }) => <Pressable {...props} android_ripple={{ color: 'transparent' }} />,
            tabBarShowLabel: false,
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
          <Tab.Screen name="Moon" component={MoonScreen} />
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
  journalPage: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 112, paddingTop: 66 },
  journalHero: { height: 125, marginHorizontal: 3 },
  journalTitleRow: { flexDirection: 'row', alignItems: 'center' },
  journalPageTitle: { color: '#171512', fontFamily: 'serif', fontSize: 33, fontWeight: '700', lineHeight: 42 },
  journalTitleIcon: { width: 30, height: 30, tintColor: '#B83A32', marginLeft: 14, transform: [{ rotate: '8deg' }] },
  journalSubtitle: { color: '#292621', fontFamily: 'serif', fontSize: 14, fontWeight: '600', marginTop: 9 },
  journalUnderlineOne: { width: 56, height: 1.2, backgroundColor: '#D97266', marginLeft: 6, marginTop: 10, transform: [{ rotate: '-5deg' }] },
  journalUnderlineKink: { width: 31, height: 1.4, backgroundColor: '#D97266', marginLeft: 59, marginTop: -3, transform: [{ rotate: '-9deg' }] },
  journalUnderlineTwo: { width: 31, height: 1.2, backgroundColor: '#D97266', marginLeft: 101, marginTop: 0, transform: [{ rotate: '2deg' }] },
  journalUnderlineTail: { width: 17, height: 1.4, backgroundColor: '#D97266', marginLeft: 128, marginTop: -2, transform: [{ rotate: '-4deg' }] },
  journalActions: { position: 'absolute', right: 0, top: -3, flexDirection: 'row', gap: 8 },
  journalActionButton: { width: 43, height: 43, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF9', shadowColor: '#554D44', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 3 },
  journalHeroScrap: { position: 'absolute', right: 4, top: 2, width: 116, height: 76, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '4deg' }] },
  journalHeroFlower: { position: 'absolute', right: 13, bottom: 7, width: 28, height: 68, opacity: 0.8, transform: [{ rotate: '5deg' }] },
  journalHeroTape: { position: 'absolute', right: 108, top: 30, width: 39, height: 24, backgroundColor: '#D97D70', opacity: 0.72, transform: [{ rotate: '33deg' }] },
  tapeNotchTop: { position: 'absolute', left: -4, top: -1, width: 8, height: 7, backgroundColor: '#FAF7F0', transform: [{ rotate: '-30deg' }] },
  tapeNotchBottom: { position: 'absolute', right: -4, bottom: -1, width: 8, height: 7, backgroundColor: '#FAF7F0', transform: [{ rotate: '-30deg' }] },
  journalLabel: { position: 'absolute', right: -1, top: 66, backgroundColor: '#E4D1B7', borderColor: '#CAB495', borderWidth: 1, paddingHorizontal: 11, paddingVertical: 5, transform: [{ rotate: '-5deg' }] },
  journalLabelText: { color: '#5A5045', fontFamily: 'serif', fontSize: 9, fontWeight: '900' },
  journalMosaic: { height: 352, justifyContent: 'space-between', marginBottom: 30 },
  journalGridRow: { height: 172, flexDirection: 'row', marginHorizontal: -4 },
  journalFeatureCard: { backgroundColor: '#FFFDF8', borderColor: 'rgba(226,218,207,0.58)', borderRadius: 10, borderWidth: 0.5, padding: 16, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.09, shadowRadius: 8, elevation: 3, overflow: 'hidden' },
  journalGridCard: { flex: 1, height: 172, marginHorizontal: 4, paddingHorizontal: 15, paddingTop: 15 },
  financeFeature: { width: '38%', height: '100%', paddingTop: 18 },
  journalMosaicRight: { flex: 1, gap: 8 },
  tennisFeature: { height: 139, paddingTop: 17 },
  journalSmallCards: { flex: 1, flexDirection: 'row', gap: 8 },
  journalSmallCard: { flex: 1, paddingHorizontal: 11, paddingTop: 17 },
  journalNumber: { color: '#B83A32', fontFamily: 'serif', fontSize: 18, fontWeight: '700' },
  journalCardLabelRow: { flexDirection: 'row', alignItems: 'baseline' },
  journalScript: { color: '#A39B92', fontFamily: 'serif', fontSize: 10, fontStyle: 'italic', fontWeight: '400', marginLeft: 5 },
  journalFeatureTitle: { color: '#171512', fontFamily: 'serif', fontSize: 15, fontWeight: '800', marginTop: 8 },
  journalFeatureTitleSmall: { color: '#171512', fontFamily: 'serif', fontSize: 13, fontWeight: '800', marginTop: 9 },
  journalSmallRule: { width: 56, height: 1, backgroundColor: '#D8C6B5', marginVertical: 10 },
  journalFeatureBody: { color: '#686159', fontFamily: 'serif', fontSize: 9.5, lineHeight: 17, marginTop: 10 },
  financeFeatureBody: { maxWidth: '74%', fontSize: 8.5, lineHeight: 16 },
  illustratedFeatureBody: { maxWidth: '52%' },
  financeIllustration: { position: 'absolute', right: 7, bottom: 5, width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  financeIllustrationImage: { width: 36, height: 36, opacity: 0.94 },
  journalFeatureBodySmall: { color: '#686159', fontFamily: 'serif', fontSize: 8.5, lineHeight: 16, marginTop: 11 },
  tennisFeatureIcon: { position: 'absolute', right: 10, bottom: 12, opacity: 0.9, transform: [{ rotate: '-18deg' }] },
  smallCardIcon: { position: 'absolute', right: 13, bottom: 11, opacity: 0.86, transform: [{ rotate: '-7deg' }] },
  tennisIllustration: { position: 'absolute', right: 7, bottom: 5, width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  tennisIllustrationImage: { width: 42, height: 42, opacity: 0.94 },
  racketHead: { position: 'absolute', right: 7, top: 0, width: 43, height: 54, borderColor: '#776C5F', borderRadius: 23, borderWidth: 2, overflow: 'hidden', transform: [{ rotate: '8deg' }] },
  racketStringVertical: { position: 'absolute', left: 20, top: 3, width: 0.7, height: 47, backgroundColor: '#B5AA9D' },
  racketStringHorizontal: { position: 'absolute', left: 3, top: 26, width: 36, height: 0.7, backgroundColor: '#B5AA9D' },
  racketStringDiagonalOne: { position: 'absolute', left: 6, top: 7, width: 1, height: 45, backgroundColor: '#C5BAAD', transform: [{ rotate: '-27deg' }] },
  racketStringDiagonalTwo: { position: 'absolute', right: 7, top: 6, width: 1, height: 45, backgroundColor: '#C5BAAD', transform: [{ rotate: '27deg' }] },
  racketThroat: { position: 'absolute', right: 29, top: 48, width: 11, height: 18, borderLeftColor: '#776C5F', borderLeftWidth: 2, borderRightColor: '#776C5F', borderRightWidth: 2, transform: [{ rotate: '29deg' }] },
  racketHandle: { position: 'absolute', right: 33, top: 62, width: 9, height: 23, backgroundColor: '#8B7A68', borderRadius: 2, transform: [{ rotate: '29deg' }] },
  tennisCoin: { position: 'absolute', right: -2, bottom: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF8', borderColor: '#CBB996', borderWidth: 1 },
  tennisCoinMark: { color: '#A59272', fontSize: 11 },
  gymIllustration: { position: 'absolute', right: 7, bottom: 5, width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  gymIllustrationImage: { width: 60, height: 60, opacity: 0.94 },
  medicalIllustration: { position: 'absolute', right: 7, bottom: 5, width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
  medicalIllustrationImage: { width: 42, height: 42, opacity: 0.94 },
  cardTapeScrap: { position: 'absolute', width: 32, height: 13, opacity: 0.62 },
  financeTape: { right: -8, top: 13, backgroundColor: '#E8D8B8', transform: [{ rotate: '8deg' }] },
  tennisTape: { right: -7, bottom: 49, backgroundColor: '#D96E62', transform: [{ rotate: '9deg' }] },
  gymTape: { left: -8, bottom: 13, backgroundColor: '#E2CBA8', transform: [{ rotate: '-12deg' }] },
  medicalTape: { right: 19, top: -5, backgroundColor: '#E7D4B8', transform: [{ rotate: '-6deg' }] },
  journalChartScrap: { position: 'absolute', right: 4, bottom: 3, width: 60, height: 55, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-evenly', backgroundColor: '#FFFDF8', borderColor: '#DED4C7', borderWidth: 0.6, paddingBottom: 9, paddingHorizontal: 4, transform: [{ rotate: '-5deg' }] },
  chartAxis: { position: 'absolute', left: 14, right: 8, bottom: 18, height: 1, backgroundColor: '#847A6E' },
  chartBar: { width: 12, backgroundColor: '#D97D70', opacity: 0.78 },
  journalSectionHeading: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 5, marginBottom: 13, marginTop: 2 },
  journalSectionTitle: { color: '#1D1A17', fontFamily: 'serif', fontSize: 17, fontWeight: '800', marginLeft: 9 },
  journalSectionRule: { flex: 1, height: 0.7, backgroundColor: '#DDD5CB', marginHorizontal: 12 },
  journalSectionMore: { color: '#7F7971', fontSize: 11 },
  journalRecordRow: { minHeight: 89, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,253,249,0.58)', borderColor: 'rgba(226,218,207,0.58)', borderRadius: 11, borderWidth: 0.5, marginBottom: 27, paddingHorizontal: 13, overflow: 'visible' },
  journalRecordIcon: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  journalRecordCopy: { flex: 1, paddingHorizontal: 12 },
  journalRecordTitle: { color: '#211E1A', fontFamily: 'serif', fontSize: 14, fontWeight: '800' },
  journalRecording: { color: '#B83A32', fontSize: 9, fontWeight: '600' },
  journalRecordDetail: { color: '#716B63', fontSize: 9.5, lineHeight: 17, marginTop: 4 },
  journalRecordMeta: { alignItems: 'flex-start', minWidth: 102 },
  journalRecordChevron: { color: '#24211D', fontFamily: 'serif', fontSize: 28, marginLeft: 6 },
  pokerTape: { position: 'absolute', right: 4, top: -9, width: 64, height: 22, opacity: 0.92, transform: [{ rotate: '9deg' }], zIndex: 2 },
  addJournalRecord: { height: 82, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderColor: '#D8B8A8', borderRadius: 10, borderStyle: 'dashed', borderWidth: 1, gap: 15 },
  addJournalCircle: { width: 43, height: 43, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderColor: '#D56A5E', borderWidth: 1.3 },
  addJournalPlus: { color: '#D56A5E', fontSize: 29, fontWeight: '200', lineHeight: 33 },
  addJournalTitle: { color: '#C74C42', fontFamily: 'serif', fontSize: 15, fontWeight: '700' },
  addJournalDetail: { color: '#777169', fontSize: 11, marginTop: 5 },
  moonPage: { flexGrow: 1, paddingHorizontal: 22, paddingBottom: 220, paddingTop: 70 },
  moonHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 30 },
  moonTitleRow: { flexDirection: 'row', alignItems: 'center' },
  moonTitle: { color: '#171512', fontFamily: 'serif', fontSize: 34, fontWeight: '700', lineHeight: 43 },
  moonTitleIcon: { marginLeft: 13, transform: [{ rotate: '-12deg' }] },
  moonSubtitle: { color: '#292621', fontFamily: 'serif', fontSize: 13, fontWeight: '600', marginTop: 8 },
  moonCalendarButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  moonCalendarDot: { position: 'absolute', right: 2, top: 3, width: 5, height: 5, borderRadius: 3, backgroundColor: '#B52323' },
  moonGreetingStack: { height: 238, marginHorizontal: -33, marginBottom: 16 },
  moonGreetingBackOne: { position: 'absolute', left: 22, right: 16, top: 6, height: 200, opacity: 0.66, transform: [{ rotate: '-2deg' }] },
  moonGreetingBackTwo: { position: 'absolute', left: 15, right: 23, top: 15, height: 202, opacity: 0.72, transform: [{ rotate: '1.2deg' }] },
  moonGreetingPaper: { position: 'absolute', left: 8, right: 8, top: 16, height: 214, paddingHorizontal: 57, paddingBottom: 30, paddingTop: 50, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.1, shadowRadius: 7, elevation: 3, transform: [{ rotate: '-0.4deg' }] },
  moonGreetingLead: { color: '#26221D', fontFamily: 'serif', fontSize: 16, fontWeight: '700', lineHeight: 25, marginBottom: 7 },
  moonGreetingText: { color: '#302B25', fontFamily: 'serif', fontSize: 15, lineHeight: 25, marginTop: 2 },
  moonGreetingFlower: { position: 'absolute', right: 34, bottom: 24, width: 39, height: 92, opacity: 0.72, transform: [{ rotate: '3deg' }] },
  moonPromptHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 17, paddingHorizontal: 53 },
  moonPromptRule: { flex: 1, height: 1, backgroundColor: '#D8D0C6' },
  moonPromptHeadingText: { color: '#48423A', fontFamily: 'serif', fontSize: 13, fontWeight: '700', paddingHorizontal: 14 },
  moonPromptList: { backgroundColor: 'transparent' },
  moonPromptRow: { minHeight: 75, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,253,248,0.32)', borderColor: 'rgba(218,210,199,0.46)', borderRadius: 5, borderWidth: 0.5, marginBottom: 4, paddingHorizontal: 15 },
  moonPromptIcon: { width: 45, height: 45, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  moonPromptCopy: { flex: 1, paddingHorizontal: 14 },
  moonPromptTitle: { color: '#27231F', fontFamily: 'serif', fontSize: 14, fontWeight: '700' },
  moonPromptDetail: { color: '#858078', fontSize: 10.5, lineHeight: 15, marginTop: 4 },
  moonPromptChevron: { color: '#8D877F', fontFamily: 'serif', fontSize: 26 },
  moonCornerFlower: { alignSelf: 'flex-end', width: 35, height: 82, marginRight: -4, marginTop: -14, opacity: 0.72, transform: [{ rotate: '8deg' }] },
  conversationHeader: { height: 94, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: 10, paddingHorizontal: 18, paddingTop: 38 },
  conversationHeaderButton: { width: 45, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
  conversationHeaderSpacer: { width: 45, height: 40 },
  conversationBackIcon: { width: 25, height: 25, tintColor: '#515151' },
  conversationTitle: { position: 'absolute', left: 70, right: 70, bottom: 17, color: '#292621', fontFamily: 'serif', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  conversationPage: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 154, paddingTop: 18 },
  assistantMessageRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 22 },
  moonAvatar: { width: 45, height: 45, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEE7F3', marginRight: 9 },
  moonAvatarIcon: { width: 26, height: 26, tintColor: '#4F4A44' },
  assistantColumn: { flex: 1, alignItems: 'flex-start' },
  assistantBubble: { maxWidth: '94%', backgroundColor: 'rgba(255,253,249,0.92)', borderColor: 'rgba(222,215,206,0.7)', borderRadius: 11, borderTopLeftRadius: 5, borderWidth: 0.6, paddingHorizontal: 17, paddingVertical: 14, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 5, elevation: 2 },
  chatText: { color: '#29251F', fontFamily: 'serif', fontSize: 14, lineHeight: 23 },
  assistantTime: { alignSelf: 'flex-end', color: '#C3BDB5', fontSize: 9, marginRight: 3, marginTop: 5 },
  userMessageRow: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '84%', marginBottom: 22 },
  userBubble: { backgroundColor: '#F2E5D4', borderRadius: 13, borderBottomRightRadius: 4, paddingHorizontal: 17, paddingVertical: 12 },
  userMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginRight: 3 },
  userTime: { color: '#8F8981', fontSize: 9 },
  readCheck: { color: '#B52323', fontSize: 11, fontWeight: '800', marginLeft: 5, letterSpacing: -3 },
  moonComposer: { position: 'absolute', left: 18, right: 18, bottom: 84, height: 48, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFDF9', borderColor: '#E5DFD6', borderRadius: 24, borderWidth: 1, paddingLeft: 15, paddingRight: 6, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 9, elevation: 8 },
  moonComposerKeyboard: { bottom: 12 },
  moonComposerInput: { flex: 1, color: '#2A2621', fontSize: 13, paddingHorizontal: 12, paddingVertical: 10 },
  moonSendButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#B52323' },
  pressed: { opacity: 0.68 },
  tabBar: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 72, backgroundColor: '#FFFDF9', borderTopColor: '#E3DDD3', borderTopWidth: 0.5, paddingBottom: 8, paddingTop: 8, shadowColor: '#4A433B', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 8 },
  tabItem: { marginHorizontal: 0 },
  tabIconWrap: { width: 56, height: 42, alignItems: 'center', justifyContent: 'center' },
  tabActiveDot: { position: 'absolute', bottom: -1, width: 4, height: 4, borderRadius: 2, backgroundColor: '#B52323' },
  customTabImage: { width: 27, height: 27 },
});
