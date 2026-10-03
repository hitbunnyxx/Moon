import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { type ComponentProps, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  ImageBackground,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { isExplicitThreadCancellation, routeMoonMessage } from './src/chat/router';
import type { ActiveMoonDomain } from './src/chat/router';
import { createEmptyFinanceMonth } from './src/finance/actions';
import {
  compactFinanceState,
  currentLocalMonth,
  formatFinanceProposal,
  isExplicitFinanceConfirmation,
  requestFinancePlanning,
  type FinanceProposal,
  validateFinanceProposalAgainstState,
} from './src/finance/conversation';
import { deriveAssetView, deriveFinanceView } from './src/finance/derive';
import { parseAssetSnapshotLink } from './src/finance/assets';
import { financeRepository } from './src/finance/repository';
import type { AssetSnapshot, FinanceViewModel, MonthlyFinanceState } from './src/finance/types';
import { pokerRepository } from './src/poker/repository';
import type { PokerEntry } from './src/poker/types';
import { aggregateMinutesByDate, heatLevelForMinutes, recordTennisSession } from './src/tennis/actions';
import { toLocalDateString } from './src/tennis/date';
import { parseTennisMessage } from './src/tennis/parser';
import { tennisRepository } from './src/tennis/repository';
import type { TennisSession } from './src/tennis/types';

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

const TENNIS_HEAT_COLORS = ['#F2F0EC', '#F7DFDC', '#F3BBB5', '#E9827B', '#C83D3D'] as const;

function TennisHeatmap({ sessions, year }: { sessions: TennisSession[]; year: number }) {
  const totals = useMemo(() => aggregateMinutesByDate(sessions), [sessions]);
  const cells = useMemo(() => Array.from({ length: 12 }, (_, month) => (
    Array.from({ length: 31 }, (_, dayIndex) => {
      const day = dayIndex + 1;
      if (day > new Date(year, month + 1, 0).getDate()) return 0;
      const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return heatLevelForMinutes(totals[date] ?? 0);
    })
  )), [totals, year]);

  return (
    <View style={styles.tennisHeatmapFrame}>
      <View style={styles.tennisMonthAxis}>
        <View style={styles.tennisAxisCorner} />
        {cells.map((_, month) => <Text key={month} style={styles.tennisMonthLabel}>{month + 1}月</Text>)}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator style={styles.tennisHeatScroll}>
        <View style={styles.tennisHeatmap}>
          <View style={styles.tennisDayLabels}>
            {Array.from({ length: 31 }, (_, day) => <Text key={day} style={styles.tennisDayLabel}>{day + 1}</Text>)}
          </View>
          {cells.map((row, month) => (
            <View key={month} style={styles.tennisHeatRow}>
              {row.map((level, day) => <View key={day} style={[styles.tennisHeatCell, { backgroundColor: TENNIS_HEAT_COLORS[level] }]} />)}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function TennisDetailScreen({ onBack, sessions }: { onBack: () => void; sessions: TennisSession[] }) {
  const year = new Date().getFullYear();
  const yearSessions = sessions.filter((session) => session.session_date.startsWith(`${year}-`));
  const totalMinutes = yearSessions.reduce((sum, session) => sum + session.duration_minutes, 0);
  const days = Object.keys(aggregateMinutesByDate(yearSessions)).length;
  const averageMinutes = yearSessions.length ? totalMinutes / yearSessions.length : 0;
  const formatHours = (minutes: number) => (minutes / 60).toFixed(minutes % 60 === 0 ? 0 : 1);
  return (
    <ScrollView contentContainerStyle={styles.tennisDetailPage} showsVerticalScrollIndicator={false} style={styles.canvas}>
      <View style={styles.tennisDetailNav}>
        <Pressable accessibilityLabel="返回 Journal" hitSlop={12} onPress={onBack} style={({ pressed }) => [styles.tennisBackButton, pressed && styles.pressed]}>
          <Image resizeMode="contain" source={require('./assets/back-icon.png')} style={styles.tennisBackIcon} />
        </Pressable>
        <Text style={styles.tennisNavTitle}>网球</Text>
        <View style={styles.tennisDetailActions}>
          <MaterialCommunityIcons color="#47433E" name="calendar-month-outline" size={27} />
        </View>
      </View>

      <View style={styles.tennisStatsCard}>
        <View style={styles.tennisStat}><View style={styles.tennisStatValueRow}><Text style={styles.tennisStatValue}>{formatHours(totalMinutes)}</Text><Text style={styles.tennisStatUnit}>小时</Text></View><Text style={styles.tennisStatLabel}>今年累计时长</Text></View>
        <View style={styles.tennisStatDivider} />
        <View style={styles.tennisStat}><View style={styles.tennisStatValueRow}><Text style={styles.tennisStatValue}>{days}</Text><Text style={styles.tennisStatUnit}>天</Text></View><Text style={styles.tennisStatLabel}>打球天数</Text></View>
        <View style={styles.tennisStatDivider} />
        <View style={styles.tennisStat}><View style={styles.tennisStatValueRow}><Text style={styles.tennisStatValue}>{formatHours(averageMinutes)}</Text><Text style={styles.tennisStatUnit}>小时/次</Text></View><Text style={styles.tennisStatLabel}>平均时长</Text></View>
        <Image resizeMode="stretch" source={require('./assets/calendar-tape.png')} style={styles.tennisStatsTape} />
      </View>

      <View style={styles.tennisYearRow}><Text style={styles.tennisYearArrow}>‹</Text><Text style={styles.tennisYear}>{year} 年</Text><Text style={styles.tennisYearArrow}>›</Text></View>
      <View style={styles.tennisLegendRow}>
        <Text style={styles.tennisLegendTitle}>打球时长（小时）</Text>
        {TENNIS_HEAT_COLORS.map((color, index) => <View key={color} style={styles.tennisLegendItem}><View style={[styles.tennisLegendSwatch, { backgroundColor: color }]} /><Text style={styles.tennisLegendText}>{['0', '0.5-1', '1-2', '2-3', '3+'][index]}</Text></View>)}
      </View>
      <TennisHeatmap sessions={yearSessions} year={year} />
      <View style={styles.tennisFooterNote}><Text style={styles.tennisFooterScript}>Keep{`\n`}the ball in play.</Text><View style={styles.tennisFooterLineOne} /><View style={styles.tennisFooterLineTwo} /></View>
    </ScrollView>
  );
}

const financeFundColors = ['#A56F54', '#B78B58', '#C35E54', '#8A7B58', '#9B765F', '#90775D'] as const;
const financeFundIcons = ['car', 'shield-check', 'airplane', 'school', 'paw', 'dots-horizontal'] as const;
const formatMoney = (cents: number) => `¥${Math.round(cents / 100).toLocaleString('zh-CN')}`;

function TapeSticker({ variant, style }: { variant: 'check' | 'beige' | 'pink'; style?: object }) {
  const source = variant === 'check'
    ? require('./assets/finance-tape-check.png')
    : variant === 'beige'
      ? require('./assets/finance-tape-beige.png')
      : require('./assets/finance-tape-pink.png');
  const variantStyle = variant === 'check' ? styles.financeTapeCheck : variant === 'beige' ? styles.financeTapeBeige : styles.financeTapePink;
  return <Image resizeMode="contain" source={source} style={[styles.financeTapeSticker, variantStyle, style]} />;
}

function FinanceTrendChart({ finance }: { finance: FinanceViewModel }) {
  const source = finance.checkpoints.length ? finance.checkpoints : [{ checkpoint_date: `${finance.month}-01`, balance_cents: finance.living_expense_reserved_cents }];
  const maxValue = Math.max(finance.living_expense_reserved_cents, ...source.map((item) => item.balance_cents), 1);
  const points = source.map((item, index) => ({ x: 44 + (source.length === 1 ? 0 : index * 193 / (source.length - 1)), y: 18 + ((maxValue - item.balance_cents) / maxValue) * 87, item }));
  return (
    <View style={styles.financeChart}>
      {[0, 1, 2, 3].map((line) => <View key={line} style={[styles.financeChartGrid, { top: 18 + line * 29 }]} />)}
      <View style={styles.financeBudgetLine} />
      {points.slice(0, -1).map((point, index) => {
        const next = points[index + 1];
        const width = Math.hypot(next.x - point.x, next.y - point.y);
        const angle = `${Math.atan2(next.y - point.y, next.x - point.x) * 180 / Math.PI}deg`;
        return <View key={index} style={[styles.financeChartLine, { left: (point.x + next.x) / 2 - width / 2, top: (point.y + next.y) / 2 - 1, width, transform: [{ rotate: angle }] }]} />;
      })}
      {points.map((point, index) => <View key={index} style={[styles.financeChartPoint, { left: point.x - 4, top: point.y - 4 }]} />)}
      {points.length ? <View style={[styles.financeChartValue, { left: Math.min(174, Math.max(44, points.at(-1)!.x - 42)), top: Math.max(18, points.at(-1)!.y - 35) }]}><Text style={styles.financeChartValueText}>{points.at(-1)!.item.checkpoint_date.slice(5).replace('-', '/')}{`\n`}剩余 {formatMoney(points.at(-1)!.item.balance_cents)}</Text></View> : null}
      <View style={styles.financeYAxis}>{[1, 0.75, 0.5, 0.25].map((ratio) => <Text key={ratio} style={styles.financeYLabel}>{formatMoney(maxValue * ratio)}</Text>)}</View>
      <View style={styles.financeChartLabels}>{points.map((point) => <Text key={`${point.item.checkpoint_date}-${point.x}`} style={styles.financeChartLabel}>{point.item.checkpoint_date.slice(5).replace('-', '/')}</Text>)}</View>
    </View>
  );
}

function FinanceDonut({ percent }: { percent: number }) {
  return (
    <View style={styles.financeDonutWrap}>
      <View style={styles.financeDonutOuter}>
        {Array.from({ length: 25 }, (_, index) => {
          const angle = (index / 25) * Math.PI * 2 - Math.PI / 2;
          return <View key={index} style={[styles.financeDonutSegment, { backgroundColor: index < Math.round(percent / 4) ? '#C83B3B' : '#E1D9CD', left: 33 + Math.cos(angle) * 27 - 3, top: 33 + Math.sin(angle) * 27 - 6, transform: [{ rotate: `${index * 14.4}deg` }] }]} />;
        })}
        <View style={styles.financeDonutInner}><Text style={styles.financeDonutLabel}>已执行</Text><Text style={styles.financeDonutValue}>{percent}%</Text></View>
      </View>
    </View>
  );
}

function FinanceDetailScreen({ financeStates, assetSnapshots, assetError, onBack }: { financeStates: MonthlyFinanceState[]; assetSnapshots: AssetSnapshot[]; assetError: string | null; onBack: () => void }) {
  const assets = deriveAssetView(assetSnapshots);
  const { width } = useWindowDimensions();
  const isCompactFinance = width <= 412;
  const financeFundCardWidth = Math.max(76, (width - 64) / 3.5 - 6);
  const months = Array.from({ length: 12 }, (_, index) => `${index + 1}月`);
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [isMonthMenuOpen, setIsMonthMenuOpen] = useState(false);
  const selectedKey = `${now.getFullYear()}-${String(selectedMonth + 1).padStart(2, '0')}`;
  const recordedMonth = financeStates.find((state) => state.month === selectedKey);
  const finance = deriveFinanceView(recordedMonth ?? createEmptyFinanceMonth(selectedKey));
  const incomeRows = [['本月工资', finance.salary_cents], ['其他收入', finance.other_income_cents], ['已规划资金', finance.planned_funds_cents], ['生活费预留', finance.living_expense_reserved_cents], ['生活费剩余', finance.living_expense_balance_cents]] as const;
  const statusRows = [
    ['#C83B3B', '已执行', finance.execution.executed],
    ['#E5DCC9', '执行中', finance.execution.pending],
    ['#B9B9B5', '未开始', finance.execution.planned],
  ] as const;
  const directionRows: [string, string, number][] = [['#5B9367', '生活费', finance.living_expense_reserved_cents], ['#E77D79', '专项', finance.planned_funds_cents], ['#B8B8B5', '未分配', Math.max(0, finance.disposable_cents)]];
  return (
    <ScrollView contentContainerStyle={styles.financeDetailPage} showsVerticalScrollIndicator={false} style={styles.canvas}>
      <View style={styles.financeDetailNav}>
        <Pressable accessibilityLabel="返回 Journal" hitSlop={12} onPress={onBack} style={({ pressed }) => [styles.tennisBackButton, pressed && styles.pressed]}>
          <Image resizeMode="contain" source={require('./assets/back-icon.png')} style={styles.tennisBackIcon} />
        </Pressable>
        <Text style={styles.financeNavTitle}>财务详情</Text>
        <Pressable accessibilityLabel="更多" hitSlop={10} style={({ pressed }) => [styles.financeMoreButton, pressed && styles.pressed]}>
          <MaterialCommunityIcons color="#47433E" name="dots-horizontal" size={27} />
        </Pressable>
      </View>

      <View style={styles.financeMonthRow}>
        <Pressable accessibilityLabel="选择月份" accessibilityRole="button" accessibilityState={{ expanded: isMonthMenuOpen }} onPress={() => setIsMonthMenuOpen((open) => !open)} style={({ pressed }) => [styles.financeMonthTape, pressed && styles.pressed]}>
          <View style={styles.financeMonthTapeScrap} />
          <Text style={styles.financeMonth}>{now.getFullYear()}年{selectedMonth + 1}月</Text>
          <MaterialCommunityIcons color="#755936" name={isMonthMenuOpen ? 'chevron-up' : 'chevron-down'} size={18} />
        </Pressable>
        {isMonthMenuOpen && (
          <View style={styles.financeMonthMenu}>
            <Text style={styles.financeMonthMenuYear}>{now.getFullYear()}年</Text>
            <View style={styles.financeMonthGrid}>
              {months.map((month, index) => (
                <Pressable key={month} accessibilityRole="button" onPress={() => { setSelectedMonth(index); setIsMonthMenuOpen(false); }} style={({ pressed }) => [styles.financeMonthOption, index === selectedMonth && styles.financeMonthOptionActive, pressed && styles.pressed]}>
                  <Text style={[styles.financeMonthOptionText, index === selectedMonth && styles.financeMonthOptionTextActive]}>{month}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </View>

      {assetError && <Text accessibilityRole="alert" style={styles.financeAvailableNote}>{assetError}</Text>}
      {assets && (
        <View style={styles.financeSnapshotCard}>
          <TapeSticker style={styles.financeSnapshotTape} variant="check" />
          <View style={styles.financeCardHeadingLeft}><Text style={styles.financeCardTitle}>最新资产快照</Text></View>
          <Text style={styles.financeBudgetText}>截至 {assets.snapshot_date} · 独立于月度收支</Text>
          <Text style={styles.financeEyebrow}>账面总资产</Text>
          <Text style={styles.financeBalance}>{formatMoney(assets.total_assets_cents)}</Text>
          <View style={styles.financeSnapshotDivider} />
          {assets.composition.map((item) => <View key={item.label} style={styles.financeIncomeRow}><Text style={styles.financeIncomeLabel}>{item.label}</Text><Text style={styles.financeIncomeValue}>{formatMoney(item.amount_cents)}</Text></View>)}
          <View style={styles.financeSnapshotDivider} />
          {assets.funds.map((fund) => <View key={fund.code} style={styles.financeIncomeRow}><Text style={styles.financeIncomeLabel}>基金 {fund.code}</Text><Text style={styles.financeIncomeValue}>{formatMoney(fund.amount_cents)}</Text></View>)}
          <Text style={styles.financeAvailableNote}>{assets.allocation_note}</Text>
          <Text style={styles.financeBudgetText}>专项金额未知 · 可自由支配现金未确定</Text>
        </View>
      )}

      <View style={styles.financeSnapshotCard}>
        <TapeSticker style={styles.financeSnapshotTape} variant="check" />
        <View style={styles.financeCardHeadingLeft}><Text style={styles.financeCardTitle}>本月资金快照</Text></View>
        {recordedMonth ? <>
        <View style={styles.financeBalanceRow}>
          <View style={styles.financeBalanceColumn}><Text style={styles.financeEyebrow}>生活费剩余</Text><View style={styles.financeAmountRow}><Text style={styles.financeBalance}>{formatMoney(finance.living_expense_balance_cents)}</Text></View><Text style={styles.financeBudgetText}>预算 {formatMoney(finance.living_expense_reserved_cents)}</Text><View style={styles.financeBudgetRow}><View style={styles.financeProgressTrack}><View style={[styles.financeProgressFill, { width: `${Math.min(100, finance.living_expense_remaining_percent)}%` }]} /></View><Text style={styles.financeProgressText}>{finance.living_expense_remaining_percent}%</Text></View></View>
          <View style={styles.financeBalanceDivider} />
          <View style={styles.financeBalanceColumn}><Text style={styles.financeEyebrow}>本月可支配结余</Text><Text style={styles.financeAvailable}>{formatMoney(finance.disposable_cents)}</Text><Text style={styles.financeAvailableNote}>（含未分配资金）</Text></View>
        </View>
        <View style={styles.financeSnapshotDivider} />
        <View style={styles.financeMiniStats}>
          <View style={styles.financeMiniStat}><Text style={styles.financeMiniLabel}>月收入</Text><Text style={styles.financeMiniValue}>{formatMoney(finance.total_income_cents)}</Text></View>
          <View style={styles.financeMiniDivider} />
          <View style={styles.financeMiniStat}><Text style={styles.financeMiniLabel}>生活费已用</Text><Text style={styles.financeMiniValue}>{formatMoney(finance.living_expense_spent_cents)}</Text></View>
          <View style={styles.financeMiniDivider} />
          <View style={styles.financeMiniStat}><Text style={styles.financeMiniLabel}>专项计划</Text><Text style={styles.financeMiniValue}>{formatMoney(finance.planned_funds_cents)}</Text></View>
        </View>
        </> : <Text style={styles.financeBudgetText}>尚未记录 · 请先记录本月收入、生活费预算和余额。资产余额不计入月度收支。</Text>}
      </View>

      <View style={[styles.financeSplitRow, isCompactFinance && styles.financeSplitRowCompact]}>
        <View style={[styles.financeHalfCard, isCompactFinance && styles.financeHalfCardCompact]}>
          <TapeSticker style={styles.financeIncomeTape} variant="beige" />
          <View style={styles.financeCardHeadingLeft}><Text style={styles.financeCardTitle}>本月收支快照</Text></View>
          {recordedMonth ? incomeRows.map(([label, value], index) => <View key={label} style={styles.financeIncomeRow}><Text style={styles.financeIncomeLabel}>{label}</Text><Text style={[styles.financeIncomeValue, index === 4 && styles.financeIncomeValueGreen]}>{formatMoney(value)}</Text></View>) : <Text style={styles.financeBudgetText}>尚未记录本月收支</Text>}
        </View>
        <View style={[styles.financeHalfCard, isCompactFinance && styles.financeHalfCardCompact]}>
          <TapeSticker style={styles.financeDirectionTape} variant="pink" />
          <View style={styles.financeCardHeadingLeft}><Text style={styles.financeCardTitle}>资金去向</Text></View>
          {recordedMonth ? (<View style={styles.financeDirectionBody}><View style={styles.financeDirectionDonut}><View style={styles.financeDirectionInner}><Text style={styles.financeDirectionAmount}>{formatMoney(finance.total_income_cents)}</Text><Text style={styles.financeDirectionLabel}>总收入</Text></View></View><View style={styles.financeDirectionLegend}>{directionRows.map(([color,label,value]) => <View key={label} style={styles.financeDirectionRow}><View style={[styles.financeDirectionDot,{backgroundColor:color}]} /><Text style={styles.financeDirectionName}>{label}</Text><Text style={styles.financeDirectionPercent}>{finance.total_income_cents ? Math.round(value / finance.total_income_cents * 100) : 0}%</Text></View>)}</View></View>) : <Text style={styles.financeBudgetText}>尚未记录本月资金分配</Text>}
        </View>
      </View>

      <View style={styles.financePaperCard}>
        <View style={styles.financeCardHeading}><Text style={styles.financeCardTitle}>生活费使用趋势</Text><View style={styles.financeTrendLegend}><Text style={styles.financeTrendBudget}>− −  预算</Text><Text style={styles.financeTrendActual}>━━  实际</Text></View></View>
        {finance.checkpoints.length > 0 ? <FinanceTrendChart finance={finance} /> : <Text style={styles.financeBudgetText}>尚未记录 · 记录不同日期的生活费余额后，这里会显示变化趋势。</Text>}
      </View>

      <View style={styles.financeBottomRow}>
      <View style={styles.financePlanCard}>
        <View style={styles.financeRibbon}><Text style={styles.financeRibbonText}>资金计划执行进度</Text></View>
        {finance.fund_plans.length > 0 ? (<View style={styles.financePlanBody}>
          <FinanceDonut percent={finance.execution_percent} />
          <View style={styles.financeLegend}>
            {statusRows.map(([color, label, value]) => (
              <View key={label} style={styles.financeLegendRow}><View style={[styles.financeLegendDot, { backgroundColor: color }]} /><Text style={styles.financeLegendLabel}>{label}</Text><Text style={styles.financeLegendValue}>{formatMoney(value.amount_cents)}  {value.percent}%</Text></View>
            ))}
          </View>
        </View>) : <Text style={styles.financeBudgetText}>尚未记录资金计划</Text>}
      </View>
      <View style={styles.financeProjectsCard}>
      <View style={styles.financeProjectsHeading}><Text style={styles.financeCardTitle}>专项资金与固定责任</Text></View>
      <ScrollView contentContainerStyle={styles.financeFundList} horizontal showsHorizontalScrollIndicator={false}>
        {finance.fund_plans.map((fund, index) => (
          <View key={fund.title} style={[styles.financeFundCard, { width: financeFundCardWidth }]}>
            <MaterialCommunityIcons color={financeFundColors[index % financeFundColors.length]} name={financeFundIcons[index % financeFundIcons.length]} size={21} />
            <Text style={styles.financeFundTitle}>{fund.title}</Text><Text numberOfLines={1} style={styles.financeFundAmount}>{formatMoney(fund.planned_cents)}</Text><Text numberOfLines={1} style={styles.financeFundSaved}>已执行 {formatMoney(fund.executed_cents)}</Text><View style={styles.financeFundTrack}><View style={[styles.financeFundFill,{width: `${fund.planned_cents ? Math.min(100, Math.round(fund.executed_cents / fund.planned_cents * 100)) : 0}%`}]} /></View><Text style={styles.financeFundProgress}>{fund.status}</Text>
          </View>
        ))}
        {finance.obligations.map((obligation, index) => (
          <View key={obligation.id} style={[styles.financeFundCard, { width: financeFundCardWidth }]}>
            <MaterialCommunityIcons color={financeFundColors[(finance.fund_plans.length + index) % financeFundColors.length]} name="calendar-check-outline" size={21} />
            <Text style={styles.financeFundTitle}>{obligation.title}</Text>
            <Text numberOfLines={1} style={styles.financeFundAmount}>{obligation.execution?.amount_cents === undefined ? '金额未知' : formatMoney(obligation.execution.amount_cents)}</Text>
            <Text numberOfLines={1} style={styles.financeFundSaved}>{obligation.cadence === 'monthly' ? '每月' : obligation.cadence === 'annual' ? '每年' : '周期性'}</Text>
            <View style={styles.financeFundTrack}><View style={[styles.financeFundFill, { width: obligation.execution?.status === 'completed' ? '100%' : '0%' }]} /></View>
            <Text style={styles.financeFundProgress}>{obligation.execution?.status === 'completed' ? '本期已完成' : '本期待处理'}</Text>
          </View>
        ))}
      </ScrollView>
      </View>
      </View>
    </ScrollView>
  );
}

type PokerReview = { title: string; amount: number; content: string };

const pokerReviews: PokerReview[] = [
  { title: '河牌圈太着急了', amount: -460, content: '转牌已经感受到对手范围很强，河牌仍然用边缘成牌跟了大注。这里应该停下来重新数一遍价值组合，给自己多十秒再决定。' },
  { title: '那手诈唬抓得不错', amount: 680, content: '对手翻牌和转牌的下注尺度不连贯，河牌的超池下注更像极化诈唬。按现场信息做了跟注，判断是对的。' },
  { title: '小盲位不要硬撑', amount: -380, content: '小盲位用弱同花连张跟注，翻后没有位置又连续支付。以后这类起手牌面对加注直接弃牌，把筹码留给更清楚的机会。' },
] as const;

function PokerAmount({ amount, style }: { amount: number; style?: ComponentProps<typeof Text>['style'] }) {
  return <Text style={[amount < 0 ? styles.pokerLoss : styles.pokerProfit, style]}>{amount > 0 ? '+' : '−'}{Math.abs(amount).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}</Text>;
}

function PokerDetailScreen({ entries, onBack }: { entries: PokerEntry[]; onBack: () => void }) {
  const [selectedReview, setSelectedReview] = useState<PokerReview | null>(null);
  const pokerSessions = entries.filter((entry) => entry.entry_type === 'session');
  const total = entries.reduce((sum, entry) => sum + entry.amount_cents, 0) / 100;


  return (
    <View style={styles.pokerScreen}>
      <ScrollView contentContainerStyle={styles.pokerPage} showsVerticalScrollIndicator={false} style={styles.canvas}>
        <View style={styles.pokerNav}>
          <Pressable accessibilityLabel="返回 Journal" hitSlop={12} onPress={onBack} style={({ pressed }) => [styles.tennisBackButton, pressed && styles.pressed]}>
            <Image resizeMode="contain" source={require('./assets/back-icon.png')} style={styles.tennisBackIcon} />
          </Pressable>
          <Text style={styles.pokerNavTitle}>德州扑克</Text>
          <View style={styles.pokerNavSpacer} />
        </View>

        <View style={styles.pokerRangeRow}>
          <Text style={styles.pokerRangeLabel}>全部时间</Text>
          <View style={styles.pokerRangeRule} />
          <Text style={styles.pokerRangeNote}>ALL RECORDS</Text>
        </View>

        <View style={styles.pokerStats}>
          <View style={styles.pokerStatBlock}><Text style={styles.pokerStatLabel}>总收益</Text><PokerAmount amount={total} style={styles.pokerStatValue} /><Text style={styles.pokerStatUnit}>元</Text></View>
          <View style={styles.pokerStatDivider} />
          <View style={styles.pokerStatBlock}><Text style={styles.pokerStatLabel}>总场次</Text><Text style={styles.pokerCount}>{pokerSessions.length}</Text><Text style={styles.pokerStatUnit}>场</Text></View>
        </View>

        <View style={styles.pokerSection}>
          <Text style={styles.pokerSectionTitle}>数据</Text>
          <View style={styles.pokerTableHeader}><Text style={[styles.pokerTableHead, styles.pokerDateColumn]}>日期</Text><Text style={[styles.pokerTableHead, styles.pokerVenueColumn]}>园区</Text><Text style={[styles.pokerTableHead, styles.pokerAmountColumn]}>盈亏（元）</Text></View>
          {pokerSessions.map((session) => <View key={session.id} style={styles.pokerTableRow}><Text style={[styles.pokerTableText, styles.pokerDateColumn]}>{session.session_date?.slice(5).replace('-', '.') ?? '/'}</Text><Text style={[styles.pokerTableText, styles.pokerVenueColumn]}>{session.venue}</Text><PokerAmount amount={session.amount_cents / 100} style={[styles.pokerTableText, styles.pokerAmountColumn]} /></View>)}
        </View>

        <View style={styles.pokerSection}>
          <Text style={styles.pokerSectionTitle}>复盘</Text>
          {pokerReviews.map((review) => <Pressable key={review.title} accessibilityLabel={`查看复盘：${review.title}`} onPress={() => setSelectedReview(review)} style={({ pressed }) => [styles.pokerReviewRow, pressed && styles.pokerReviewPressed]}><Text numberOfLines={1} style={styles.pokerReviewTitle}>{review.title}</Text><PokerAmount amount={review.amount} style={styles.pokerReviewAmount} /></Pressable>)}
        </View>
      </ScrollView>

      <Modal animationType="fade" onRequestClose={() => setSelectedReview(null)} transparent visible={selectedReview !== null}>
        <Pressable accessibilityLabel="点击背景关闭复盘" onPress={() => setSelectedReview(null)} style={styles.pokerOverlay}>
          <Pressable accessibilityRole="summary" onPress={(event) => event.stopPropagation()} style={styles.pokerPopup}>
            <Text style={styles.pokerPopupText}>{selectedReview?.content}</Text>
            <Pressable accessibilityLabel="关闭复盘" accessibilityRole="button" hitSlop={10} onPress={() => setSelectedReview(null)} style={({ pressed }) => [styles.pokerPopupClose, pressed && styles.pressed]}>
              <Text style={styles.pokerPopupCloseText}>关闭</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function JournalScreen({ financeStates, assetSnapshots, assetError, pokerEntries, sessions }: { financeStates: MonthlyFinanceState[]; assetSnapshots: AssetSnapshot[]; assetError: string | null; pokerEntries: PokerEntry[]; sessions: TennisSession[] }) {
  const [isTennisOpen, setIsTennisOpen] = useState(false);
  const [isFinanceOpen, setIsFinanceOpen] = useState(false);
  const [isPokerOpen, setIsPokerOpen] = useState(false);
  useEffect(() => {
    if (!isFinanceOpen && !isPokerOpen) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isFinanceOpen) setIsFinanceOpen(false);
      if (isPokerOpen) setIsPokerOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [isFinanceOpen, isPokerOpen]);
  if (isFinanceOpen) return <FinanceDetailScreen financeStates={financeStates} assetSnapshots={assetSnapshots} assetError={assetError} onBack={() => setIsFinanceOpen(false)} />;
  if (isTennisOpen) return <TennisDetailScreen onBack={() => setIsTennisOpen(false)} sessions={sessions} />;
  if (isPokerOpen) return <PokerDetailScreen entries={pokerEntries} onBack={() => setIsPokerOpen(false)} />;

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
        <Pressable accessibilityLabel="打开财务记录" onPress={() => setIsFinanceOpen(true)} style={({ pressed }) => [styles.journalFeatureCard, styles.journalGridCard, pressed && styles.pressed]}>
          <View style={styles.journalCardLabelRow}><Text style={styles.journalNumber}>01</Text><Text style={styles.journalScript}>finance</Text></View>
          <Text style={styles.journalFeatureTitle}>财务记录  →</Text>
          <Text style={[styles.journalFeatureBody, styles.financeFeatureBody]}>· 月度快照 / 资金计划{`\n`}· 目标追踪 / 资产全景{`\n`}· 收支回顾 / 年度 KPI</Text>
          <View style={styles.financeIllustration}><Image resizeMode="contain" source={require('./assets/finance-illustration.png')} style={styles.financeIllustrationImage} /></View>
          <View style={[styles.cardTapeScrap, styles.financeTape]} />
        </Pressable>
        <Pressable accessibilityLabel="打开网球记录" onPress={() => setIsTennisOpen(true)} style={({ pressed }) => [styles.journalFeatureCard, styles.journalGridCard, pressed && styles.pressed]}>
          <View style={styles.journalCardLabelRow}><Text style={styles.journalNumber}>02</Text><Text style={styles.journalScript}>tennis</Text></View>
          <Text style={styles.journalFeatureTitle}>网球记录  →</Text>
          <Text style={[styles.journalFeatureBody, styles.illustratedFeatureBody]}>打卡热力图{`\n`}场次统计{`\n`}成长轨迹</Text>
          <View style={styles.tennisIllustration}>
            <Image resizeMode="contain" source={require('./assets/tennis-illustration.png')} style={styles.tennisIllustrationImage} />
          </View>
          <View style={[styles.cardTapeScrap, styles.tennisTape]} />
        </Pressable>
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
      <Pressable accessibilityLabel="打开德州扑克记录" onPress={() => setIsPokerOpen(true)} style={({ pressed }) => [styles.journalRecordRow, pressed && styles.pressed]}>
        <Image resizeMode="stretch" source={require('./assets/calendar-tape.png')} style={styles.pokerTape} />
        <View style={[styles.journalRecordIcon, { backgroundColor: '#F0E5D8' }]}><MaterialCommunityIcons color="#302B25" name="cards-spade-outline" size={32} /></View>
        <View style={styles.journalRecordCopy}><Text style={styles.journalRecordTitle}>德州扑克  <Text style={styles.journalRecording}>记录中</Text></Text><Text style={styles.journalRecordDetail}>每场结果 · 收益统计</Text></View>
        <View style={styles.journalRecordMeta}><Text style={styles.journalRecordDetail}>最近一场：+609 元</Text><Text style={styles.journalRecordDetail}>最近半年：+2,843 元</Text></View><Text style={styles.journalRecordChevron}>›</Text>
      </Pressable>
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

type ConversationMessage = { id: string; role: 'user' | 'assistant'; text: string };

function MoonConversation({ conversationMessages, isKeyboardVisible, message, onBack, onChangeMessage, onSend }: { conversationMessages: ConversationMessage[]; isKeyboardVisible: boolean; message: string; onBack: () => void; onChangeMessage: (value: string) => void; onSend: () => void }) {
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [conversationMessages, isKeyboardVisible]);

  return (
    <View style={styles.canvas}>
      <View style={styles.conversationHeader}>
        <Pressable accessibilityLabel="返回 Moon 首页" hitSlop={12} onPress={onBack} style={styles.conversationHeaderButton}>
          <Image resizeMode="contain" source={require('./assets/back-icon.png')} style={styles.conversationBackIcon} />
        </Pressable>
        <Text style={styles.conversationTitle}>Moon</Text>
        <View style={styles.conversationHeaderSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.conversationPage}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: conversationMessages.length > 0 })}
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
      >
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

        {conversationMessages.map((item) => item.role === 'user' ? (
          <View key={item.id} style={styles.userMessageRow}>
            <View style={styles.userBubble}><Text style={styles.chatText}>{item.text}</Text></View>
            <View style={styles.userMeta}><Text style={styles.readCheck}>✓✓</Text></View>
          </View>
        ) : (
          <View key={item.id} style={styles.assistantMessageRow}>
            <MoonAvatar />
            <View style={styles.assistantColumn}>
              <View style={styles.assistantBubble}><Text style={styles.chatText}>{item.text}</Text></View>
            </View>
          </View>
        ))}
      </ScrollView>

      <MoonComposer isKeyboardVisible={isKeyboardVisible} message={message} onChangeMessage={onChangeMessage} onSend={onSend} />
    </View>
  );
}

function MoonScreen({ financeStates, onFinanceUpdated, onSessionRecorded }: { financeStates: MonthlyFinanceState[]; onFinanceUpdated: (state: MonthlyFinanceState) => void; onSessionRecorded: (session: TennisSession) => void }) {
  const [message, setMessage] = useState('');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isConversationOpen, setIsConversationOpen] = useState(false);
  const [conversationMessages, setConversationMessages] = useState<ConversationMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [activeDomain, setActiveDomain] = useState<ActiveMoonDomain>(null);
  const [pendingFinanceProposal, setPendingFinanceProposal] = useState<FinanceProposal | null>(null);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setIsKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  async function sendMessage() {
    const text = message.trim();
    if (!text || isSending) return;
    setIsConversationOpen(true);
    setMessage('');
    const userMessage: ConversationMessage = { id: `user-${Date.now()}`, role: 'user', text };
    const priorMessages = conversationMessages;
    setConversationMessages((current) => [...current, userMessage]);
    if (activeDomain && isExplicitThreadCancellation(text)) {
      setActiveDomain(null);
      setPendingFinanceProposal(null);
      setConversationMessages((current) => [...current, {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: '好的，这次记录已取消，没有写入任何数据。',
      }]);
      return;
    }
    if (pendingFinanceProposal && isExplicitFinanceConfirmation(text)) {
      setIsSending(true);
      try {
        const state = await financeRepository.executeMany(pendingFinanceProposal.actions);
        onFinanceUpdated(state);
        setActiveDomain(null);
        setPendingFinanceProposal(null);
        setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: `${state.month} 的财务计划已更新，Finance Detail 已同步。` }]);
      } catch (error) {
        const detail = error instanceof Error ? error.message : '请稍后再试。';
        setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: `这次没有保存成功：${detail}` }]);
      } finally {
        setIsSending(false);
      }
      return;
    }
    const domain = routeMoonMessage(text, { activeDomain });
    if (domain === 'finance') {
      setIsSending(true);
      setActiveDomain('finance');
      setPendingFinanceProposal(null);
      try {
        const month = pendingFinanceProposal?.month ?? currentLocalMonth();
        const response = await requestFinancePlanning({
          message: text,
          month,
          financeState: compactFinanceState(financeStates, month),
          turns: priorMessages.slice(-8).map(({ role, text: turnText }) => ({ role, text: turnText })),
        });
        const proposalError = response.kind === 'proposal'
          ? validateFinanceProposalAgainstState(response.proposal, compactFinanceState(financeStates, response.proposal.month))
          : null;
        if (response.kind === 'proposal' && !proposalError) setPendingFinanceProposal(response.proposal);
        const reply = response.kind === 'proposal'
          ? (proposalError ? `${proposalError} 没有写入任何数据。` : formatFinanceProposal(response.proposal))
          : response.reply;
        setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: reply }]);
      } catch (error) {
        const detail = error instanceof Error ? error.message : '请稍后再试。';
        setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: `这次无法完成财务规划：${detail} 没有写入任何数据。` }]);
      } finally {
        setIsSending(false);
      }
      return;
    }
    if (domain === 'unknown') {
      setConversationMessages((current) => [...current, {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: '我还不能确定你想更新财务还是记录网球，所以没有写入任何数据。请明确告诉我具体领域和内容。',
      }]);
      return;
    }
    setActiveDomain('tennis');
    setPendingFinanceProposal(null);
    const parsed = parseTennisMessage(text);
    if (!parsed.ok) {
      setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: parsed.message }]);
      return;
    }
    setIsSending(true);
    try {
      const result = await recordTennisSession(parsed.proposal, tennisRepository);
      if (!result.ok) {
        setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: result.message }]);
        return;
      }
      onSessionRecorded(result.session);
      setActiveDomain(null);
      const hours = result.session.duration_minutes / 60;
      const duration = Number.isInteger(hours) ? `${hours} 小时` : `${result.session.duration_minutes} 分钟`;
      const day = result.session.session_date === toLocalDateString(new Date()) ? '今天' : result.session.session_date;
      setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: `记下了，${day}网球 ${duration}。` }]);
    } catch {
      setConversationMessages((current) => [...current, { id: `assistant-${Date.now()}`, role: 'assistant', text: '这次没有保存成功，请检查网络后再试。' }]);
    } finally {
      setIsSending(false);
    }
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
          conversationMessages={conversationMessages}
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
  const [tennisSessions, setTennisSessions] = useState<TennisSession[]>([]);
  const [pokerEntries, setPokerEntries] = useState<PokerEntry[]>([]);
  const [financeStates, setFinanceStates] = useState<MonthlyFinanceState[]>([]);
  const [assetSnapshots, setAssetSnapshots] = useState<AssetSnapshot[]>([]);
  const [assetError, setAssetError] = useState<string | null>(null);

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

  useEffect(() => {
    tennisRepository.load().then(setTennisSessions).catch(() => undefined);
    pokerRepository.load().then(setPokerEntries).catch(() => undefined);
    financeRepository.loadAll().then(setFinanceStates).catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    let confirming = false;
    async function handleAssetLink(url: string | null) {
      try {
        const input = parseAssetSnapshotLink(url);
        if (!input || confirming) return;
        const preview = deriveAssetView([{ ...input, recorded_at: new Date().toISOString() }])!;
        confirming = true;
        Alert.alert('导入资产快照', `${input.snapshot_date}\n账面总资产 ${formatMoney(preview.total_assets_cents)}\n银行卡含专项资金，未拆分。专项金额和可自由支配现金保持未知。`, [
          { text: '取消', style: 'cancel', onPress: () => { confirming = false; } },
          { text: '导入', onPress: async () => {
            try {
              const snapshots = await financeRepository.importAssetSnapshot(input);
              if (active) { setAssetSnapshots(snapshots); setAssetError(null); }
              Alert.alert('资产快照已保存', '可在 Journal → 财务查看。相同快照不会重复写入，已有历史记录保留。');
            } catch {
              if (active) setAssetError('资产快照导入失败，已有记录已保留。');
              Alert.alert('未能导入', '请检查快照内容或存储状态后重试。已有记录已保留。');
            } finally { confirming = false; }
          } },
        ], { cancelable: false });
      } catch {
        Alert.alert('快照无效', '未写入数据，请检查导入内容。');
      }
    }
    const loaded = financeRepository.loadAssetSnapshots().then((snapshots) => {
      if (active) setAssetSnapshots(snapshots);
    }).catch(() => { if (active) setAssetError('资产快照未能读取，已有记录已保留。'); });
    const subscription = Linking.addEventListener('url', ({ url }) => {
      void loaded.then(() => { if (active) void handleAssetLink(url); });
    });
    void loaded.then(() => Linking.getInitialURL()).then((url) => {
      if (active) void handleAssetLink(url);
    }).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);

  function updateFinanceState(next: MonthlyFinanceState) {
    setFinanceStates((current) => [
      ...current.filter((state) => state.month !== next.month).map((state) => ({ ...state, obligations: next.obligations })),
      next,
    ]);
  }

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
          <Tab.Screen name="Journal">
            {() => <JournalScreen financeStates={financeStates} assetSnapshots={assetSnapshots} assetError={assetError} pokerEntries={pokerEntries} sessions={tennisSessions} />}
          </Tab.Screen>
          <Tab.Screen name="Moon">
            {() => <MoonScreen financeStates={financeStates} onFinanceUpdated={updateFinanceState} onSessionRecorded={(session) => setTennisSessions((current) => [...current.filter((item) => item.id !== session.id), session])} />}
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
  tennisDetailPage: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 132, paddingTop: 50 },
  tennisDetailNav: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  tennisBackButton: { width: 38, height: 42, alignItems: 'flex-start', justifyContent: 'center' },
  tennisBackIcon: { width: 24, height: 24, tintColor: '#47433E' },
  tennisNavTitle: { position: 'absolute', left: 52, right: 52, color: '#1A1815', fontFamily: 'serif', fontSize: 24, fontWeight: '800', textAlign: 'center' },
  tennisDetailActions: { minWidth: 38, height: 42, alignItems: 'center', justifyContent: 'center' },
  tennisStatsCard: { height: 112, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,253,249,0.94)', borderColor: 'rgba(230,222,212,0.6)', borderRadius: 18, borderWidth: 0.5, marginHorizontal: -2, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.11, shadowRadius: 11, elevation: 5 },
  tennisStat: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tennisStatValueRow: { flexDirection: 'row', alignItems: 'baseline' },
  tennisStatValue: { color: '#B83A32', fontFamily: 'serif', fontSize: 27, fontWeight: '800' },
  tennisStatUnit: { color: '#B83A32', fontFamily: 'serif', fontSize: 10, fontWeight: '700', marginLeft: 5 },
  tennisStatLabel: { color: '#7E7870', fontFamily: 'serif', fontSize: 12, fontWeight: '600', marginTop: 10 },
  tennisStatDivider: { width: 1, height: 60, backgroundColor: '#E5DED5' },
  tennisStatsTape: { position: 'absolute', right: -10, bottom: -8, width: 70, height: 23, opacity: 0.68, transform: [{ rotate: '-8deg' }], zIndex: 2 },
  tennisYearRow: { height: 75, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  tennisYear: { color: '#2C2925', fontFamily: 'serif', fontSize: 19, fontWeight: '700' },
  tennisYearArrow: { color: '#282521', fontFamily: 'serif', fontSize: 33, fontWeight: '300', marginTop: -3 },
  tennisLegendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  tennisLegendTitle: { color: '#38342F', fontFamily: 'serif', fontSize: 10.5, fontWeight: '700', marginRight: 4 },
  tennisLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tennisLegendSwatch: { width: 11, height: 11, borderRadius: 3 },
  tennisLegendText: { color: '#4E4943', fontSize: 8.5 },
  tennisHeatmapFrame: { height: 278, flexDirection: 'row' },
  tennisMonthAxis: { width: 38, zIndex: 2 },
  tennisAxisCorner: { height: 24 },
  tennisMonthLabel: { height: 19, color: '#38342F', fontFamily: 'serif', fontSize: 10.5, fontWeight: '700', textAlignVertical: 'center' },
  tennisHeatScroll: { flex: 1 },
  tennisHeatmap: { width: 463, paddingBottom: 13 },
  tennisDayLabels: { height: 24, flexDirection: 'row', gap: 2 },
  tennisDayLabel: { width: 13, color: '#514C46', fontSize: 7.5, textAlign: 'center' },
  tennisHeatRow: { height: 19, flexDirection: 'row', alignItems: 'center', gap: 2 },
  tennisHeatCell: { width: 13, height: 13, borderRadius: 3 },
  tennisFooterNote: { height: 88, justifyContent: 'center', marginTop: 14, marginLeft: 7 },
  tennisFooterScript: { color: '#8D7564', fontFamily: 'serif', fontSize: 14, fontStyle: 'italic', lineHeight: 20, transform: [{ rotate: '-5deg' }] },
  tennisFooterLineOne: { width: 70, height: 1, backgroundColor: '#A88975', marginLeft: 18, marginTop: 3, transform: [{ rotate: '-7deg' }] },
  tennisFooterLineTwo: { width: 43, height: 1, backgroundColor: '#A88975', marginLeft: 52, marginTop: 3, transform: [{ rotate: '-2deg' }] },
  financeDetailPage: { flexGrow: 1, paddingBottom: 108, paddingTop: 48 },
  financeDetailNav: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, paddingHorizontal: 20 },
  financeNavTitle: { position: 'absolute', left: 60, right: 60, color: '#171512', fontFamily: 'serif', fontSize: 21, fontWeight: '800', textAlign: 'center' },
  financeMoreButton: { width: 38, height: 42, alignItems: 'flex-end', justifyContent: 'center' },
  financeMonthRow: { height: 61, alignItems: 'flex-start', marginBottom: 8, paddingHorizontal: 21, zIndex: 20 },
  financeMonthTape: { width: 151, height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#F1DDB8', shadowColor: '#7B674E', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 2, transform: [{ rotate: '-2deg' }] },
  financeMonthTapeScrap: { position: 'absolute', left: -10, top: 9, width: 24, height: 14, backgroundColor: '#EDC47E', opacity: 0.8, transform: [{ rotate: '-28deg' }] },
  financeMonth: { color: '#755936', fontFamily: 'serif', fontSize: 14, fontWeight: '800' },
  financeMonthMenu: { position: 'absolute', left: 21, top: 48, width: 246, backgroundColor: '#FFFDF9', borderColor: '#E4D7C5', borderRadius: 10, borderWidth: 0.5, padding: 12, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 9, zIndex: 30 },
  financeMonthMenuYear: { color: '#6F5639', fontFamily: 'serif', fontSize: 12, fontWeight: '800', marginBottom: 9 },
  financeMonthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  financeMonthOption: { width: '25%', height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  financeMonthOptionActive: { backgroundColor: '#F0DDBD' },
  financeMonthOptionText: { color: '#51483E', fontFamily: 'serif', fontSize: 12, fontWeight: '600' },
  financeMonthOptionTextActive: { color: '#A33E35', fontWeight: '800' },
  financeTapeSticker: { position: 'absolute', zIndex: 3 },
  financeTapeBeige: { width: 58, height: 38 },
  financeTapePink: { width: 27, height: 52 },
  financeTapeCheck: { width: 78, height: 50 },
  financeSnapshotTape: { right: 12, top: -18, transform: [{ rotate: '4deg' }] },
  financeIncomeTape: { left: '50%', top: -17, marginLeft: -29, transform: [{ rotate: '-3deg' }] },
  financeDirectionTape: { right: 2, bottom: -5, transform: [{ rotate: '83deg' }] },
  financeSectionTitle: { color: '#25211D', fontFamily: 'serif', fontSize: 17, fontWeight: '800', marginBottom: 12, paddingHorizontal: 20 },
  financeSnapshotCard: { minHeight: 190, backgroundColor: '#FFFDF9', borderColor: '#E8E0D6', borderRadius: 8, borderWidth: 0.5, marginBottom: 12, marginHorizontal: 18, paddingBottom: 20, paddingHorizontal: 19, paddingTop: 20, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 5, elevation: 2 },
  financeCardHeadingLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 },
  financeBalanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  financeBalanceColumn: { flex: 1, paddingHorizontal: 2 },
  financeBalanceDivider: { width: 1, height: 66, backgroundColor: '#E2D8CA', marginHorizontal: 19 },
  financeEyebrow: { color: '#28241F', fontFamily: 'serif', fontSize: 12, fontWeight: '800' },
  financeAmountRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 3 },
  financeBalance: { color: '#C83E3B', fontFamily: 'serif', fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  financeBudgetText: { color: '#6F5A41', fontFamily: 'serif', fontSize: 10, fontWeight: '600', marginTop: 3 },
  financeBudgetRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  financeProgressText: { color: '#755E42', fontFamily: 'serif', fontSize: 10, fontWeight: '800', marginLeft: 6 },
  financeAvailable: { color: '#171512', fontFamily: 'serif', fontSize: 21, fontWeight: '800', marginTop: 7 },
  financeAvailableNote: { color: '#4E4943', fontFamily: 'serif', fontSize: 9, marginTop: 4 },
  financeBudgetStamp: { width: 62, height: 62, borderColor: '#D7C4B3', borderRadius: 31, borderWidth: 1, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '4deg' }] },
  financeBudgetStampValue: { color: '#9C5E55', fontFamily: 'serif', fontSize: 17, fontWeight: '800' },
  financeBudgetStampLabel: { color: '#8A8178', fontFamily: 'serif', fontSize: 8, fontWeight: '700', marginTop: 1 },
  financeProgressTrack: { flex: 1, height: 6, backgroundColor: '#F1CECE', borderRadius: 3, overflow: 'hidden' },
  financeProgressFill: { width: '52%', height: '100%', backgroundColor: '#B84A42', borderRadius: 3 },
  financeDisposableRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 9 },
  financeDisposableLabel: { color: '#817A72', fontSize: 10 },
  financeDisposableValue: { color: '#514B44', fontFamily: 'serif', fontSize: 11, fontWeight: '700' },
  financeSnapshotDivider: { height: 1, backgroundColor: '#E7E0D7', marginVertical: 13 },
  financeMiniStats: { flexDirection: 'row', alignItems: 'center' },
  financeMiniStat: { flex: 1, alignItems: 'center' },
  financeMiniLabel: { color: '#8B847B', fontSize: 9.5 },
  financeMiniValue: { color: '#35312C', fontFamily: 'serif', fontSize: 13, fontWeight: '800', marginTop: 5 },
  financeMiniDivider: { width: 1, height: 31, backgroundColor: '#E8E1D9' },
  financeSnapshotClip: { position: 'absolute', right: -4, top: 2, transform: [{ rotate: '-12deg' }] },
  financeSplitRow: { minHeight: 210, flexDirection: 'row', marginBottom: 12, marginHorizontal: 17 },
  financeSplitRowCompact: { flexDirection: 'column' },
  financeHalfCard: { flex: 1, minHeight: 210, backgroundColor: '#FFFDF9', borderColor: '#E8E0D6', borderRadius: 8, borderWidth: 0.5, marginHorizontal: 2, paddingBottom: 18, paddingHorizontal: 14, paddingTop: 18, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 5, elevation: 2 },
  financeHalfCardCompact: { flex: 0, minHeight: 210, marginBottom: 12, paddingBottom: 20, paddingHorizontal: 20, paddingTop: 20 },
  financeIncomeRow: { height: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomColor: '#E8E0D5', borderBottomWidth: 0.5 },
  financeIncomeLabel: { color: '#27231F', fontFamily: 'serif', fontSize: 10.5, fontWeight: '600' },
  financeIncomeValue: { color: '#1F1C18', fontFamily: 'serif', fontSize: 10.5, fontWeight: '800' },
  financeIncomeValueGreen: { color: '#337C3F' },
  financeScript: { color: '#9A7046', fontFamily: 'serif', fontSize: 9, fontStyle: 'italic', fontWeight: '700', marginTop: 9, transform: [{ rotate: '-2deg' }] },
  financeIncomeClip: { position: 'absolute', left: -4, top: 1, transform: [{ rotate: '-8deg' }] },
  financeDirectionBody: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  financeDirectionDonut: { width: 86, height: 86, borderColor: '#6394BF', borderRadius: 43, borderTopColor: '#5B9367', borderRightColor: '#6394BF', borderBottomColor: '#E77D79', borderLeftColor: '#F1BF59', borderWidth: 18, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-12deg' }] },
  financeDirectionInner: { width: 51, height: 51, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF9', transform: [{ rotate: '12deg' }] },
  financeDirectionAmount: { color: '#1E1B18', fontFamily: 'serif', fontSize: 10.5, fontWeight: '800' },
  financeDirectionLabel: { color: '#514B44', fontFamily: 'serif', fontSize: 7.5, marginTop: 2 },
  financeDirectionLegend: { flex: 1, paddingLeft: 10 },
  financeDirectionRow: { height: 21, flexDirection: 'row', alignItems: 'center' },
  financeDirectionDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  financeDirectionName: { flex: 1, color: '#3C3731', fontFamily: 'serif', fontSize: 9.5, fontWeight: '700' },
  financeDirectionPercent: { color: '#28241F', fontFamily: 'serif', fontSize: 9.5, fontWeight: '800' },
  financeDirectionScript: { alignSelf: 'flex-end', marginRight: 8, marginTop: 7 },
  financePaperCard: { backgroundColor: 'rgba(255,253,249,0.9)', borderRadius: 9, marginBottom: 12, marginHorizontal: 18, paddingBottom: 12, paddingHorizontal: 14, paddingTop: 13 },
  financeCardHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  financeCardTitle: { color: '#211E1A', fontFamily: 'serif', fontSize: 13, fontWeight: '800' },
  financeCardMeta: { color: '#918A82', fontFamily: 'serif', fontSize: 9.5 },
  financeTrendLegend: { flexDirection: 'row', gap: 12 },
  financeTrendBudget: { color: '#D95050', fontSize: 9, fontWeight: '700' },
  financeTrendActual: { color: '#C83434', fontSize: 9, fontWeight: '700' },
  financeChart: { alignSelf: 'center', width: 248, height: 136, overflow: 'hidden' },
  financeChartGrid: { position: 'absolute', left: 42, right: 5, height: 1, backgroundColor: '#ECE6DF' },
  financeBudgetLine: { position: 'absolute', left: 43, top: 39, width: 195, height: 1, borderColor: '#E77A74', borderStyle: 'dashed', borderTopWidth: 1, transform: [{ rotate: '8.5deg' }] },
  financeChartLine: { position: 'absolute', height: 2, backgroundColor: '#B84A42', borderRadius: 1 },
  financeChartPoint: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFDF9', borderColor: '#B84A42', borderWidth: 2 },
  financeChartValue: { position: 'absolute', backgroundColor: '#FBF0DB', borderRadius: 4, paddingHorizontal: 7, paddingVertical: 5 },
  financeChartValueText: { color: '#75552F', fontFamily: 'serif', fontSize: 8.5, fontWeight: '800', lineHeight: 13 },
  financeYAxis: { position: 'absolute', left: 0, top: 17, width: 38, height: 90, justifyContent: 'space-between' },
  financeYLabel: { color: '#806747', fontFamily: 'serif', fontSize: 7 },
  financeChartLabels: { position: 'absolute', left: 32, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between' },
  financeChartLabel: { width: 38, color: '#806747', fontFamily: 'serif', fontSize: 7.5, fontWeight: '600', textAlign: 'center' },
  financeBottomRow: { marginHorizontal: 18 },
  financePlanCard: { minHeight: 168, backgroundColor: '#FFFDF9', borderColor: '#E8E0D6', borderRadius: 8, borderWidth: 0.5, marginBottom: 12, paddingBottom: 14, paddingHorizontal: 18, paddingTop: 32, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 5, elevation: 2 },
  financeRibbon: { position: 'absolute', left: -3, top: 6, backgroundColor: '#C83B3B', paddingHorizontal: 10, paddingVertical: 5, transform: [{ rotate: '-2deg' }] },
  financeRibbonText: { color: '#FFFFFF', fontFamily: 'serif', fontSize: 9.5, fontWeight: '800' },
  financePlanBody: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingTop: 9 },
  financeDonutWrap: { width: 112, alignItems: 'center' },
  financeDonutOuter: { width: 70, height: 70, alignItems: 'center', justifyContent: 'center' },
  financeDonutSegment: { position: 'absolute', width: 6, height: 12, borderRadius: 3 },
  financeDonutInner: { width: 45, height: 45, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFDF9', zIndex: 2 },
  financeDonutValue: { color: '#3A3530', fontFamily: 'serif', fontSize: 14, fontWeight: '800' },
  financeDonutLabel: { color: '#3A3530', fontFamily: 'serif', fontSize: 8, fontWeight: '700' },
  financeLegend: { flex: 1, maxWidth: 190, paddingLeft: 12 },
  financeLegendRow: { height: 30, flexDirection: 'row', alignItems: 'center' },
  financeLegendDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  financeLegendLabel: { color: '#49433D', fontFamily: 'serif', fontSize: 11, fontWeight: '700' },
  financeLegendValue: { flex: 1, color: '#795E3C', fontFamily: 'serif', fontSize: 10, fontWeight: '700', textAlign: 'right' },
  financeProjectsCard: { minHeight: 178, backgroundColor: '#FFFDF9', borderColor: '#E8E0D6', borderRadius: 8, borderWidth: 0.5, padding: 14, shadowColor: '#4A433B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 5, elevation: 2 },
  financeProjectsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  financeProjectsCount: { color: '#8C6A40', fontFamily: 'serif', fontSize: 11, fontWeight: '700' },
  financeFundList: { paddingBottom: 12, paddingRight: 6 },
  financeFundCard: { alignItems: 'center', backgroundColor: '#F8F0E3', borderRadius: 6, marginHorizontal: 3, paddingBottom: 8, paddingHorizontal: 3, paddingTop: 9 },
  financeFundTitle: { color: '#2F2A25', fontFamily: 'serif', fontSize: 10, fontWeight: '800', marginTop: 5 },
  financeFundAmount: { color: '#211E1A', fontFamily: 'serif', fontSize: 9, fontWeight: '800', marginTop: 3 },
  financeFundSaved: { color: '#7F684A', fontFamily: 'serif', fontSize: 7.5, fontWeight: '600', marginTop: 5 },
  financeFundTrack: { width: '86%', height: 3, backgroundColor: '#DED0BC', borderRadius: 2, marginTop: 3, overflow: 'hidden' },
  financeFundFill: { height: '100%', backgroundColor: '#A66E4B' },
  financeFundProgress: { color: '#8C6A40', fontSize: 8, fontWeight: '700', marginTop: 3 },
  pokerScreen: { flex: 1, backgroundColor: '#FAF7F0' },
  pokerPage: { flexGrow: 1, paddingBottom: 106, paddingHorizontal: 20, paddingTop: 48 },
  pokerNav: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 },
  pokerNavTitle: { position: 'absolute', left: 52, right: 52, color: '#1A1815', fontFamily: 'serif', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  pokerNavSpacer: { width: 38 },
  pokerRangeRow: { height: 44, flexDirection: 'row', alignItems: 'center' },
  pokerRangeLabel: { color: '#6A4B33', fontFamily: 'serif', fontSize: 14, fontWeight: '800' },
  pokerRangeRule: { flex: 1, height: 1, backgroundColor: '#D7C9B9', marginHorizontal: 12 },
  pokerRangeNote: { color: '#A89B8D', fontFamily: 'serif', fontSize: 8, letterSpacing: 1.4 },
  pokerStats: { height: 91, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,253,249,0.78)', marginBottom: 18, paddingHorizontal: 12 },
  pokerStatBlock: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  pokerStatDivider: { width: 1, height: 46, backgroundColor: '#DED3C6' },
  pokerStatLabel: { position: 'absolute', top: -19, color: '#83796F', fontFamily: 'serif', fontSize: 10, fontWeight: '600' },
  pokerStatValue: { fontFamily: 'serif', fontSize: 25, fontWeight: '800' },
  pokerCount: { color: '#29251F', fontFamily: 'serif', fontSize: 25, fontWeight: '800' },
  pokerStatUnit: { color: '#756B61', fontFamily: 'serif', fontSize: 9, fontWeight: '700', marginLeft: 5 },
  pokerSection: { marginBottom: 18 },
  pokerSectionTitle: { color: '#25211D', fontFamily: 'serif', fontSize: 16, fontWeight: '800', marginBottom: 9 },
  pokerTableHeader: { height: 30, flexDirection: 'row', alignItems: 'center', borderBottomColor: '#BFB1A1', borderBottomWidth: 1, borderTopColor: '#D8CEC2', borderTopWidth: 1 },
  pokerTableHead: { color: '#887C70', fontFamily: 'serif', fontSize: 9, fontWeight: '700' },
  pokerTableRow: { height: 34, flexDirection: 'row', alignItems: 'center', borderBottomColor: '#E3DAD0', borderBottomWidth: 0.7 },
  pokerTableText: { color: '#3A3530', fontFamily: 'serif', fontSize: 11, fontWeight: '600' },
  pokerDateColumn: { width: '25%' },
  pokerVenueColumn: { width: '43%' },
  pokerAmountColumn: { width: '32%', textAlign: 'right' },
  pokerProfit: { color: '#B84139', fontFamily: 'serif', fontWeight: '800' },
  pokerLoss: { color: '#3F7C53', fontFamily: 'serif', fontWeight: '800' },
  pokerReviewRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', borderBottomColor: '#DED4C8', borderBottomWidth: 0.7, paddingHorizontal: 2 },
  pokerReviewPressed: { backgroundColor: 'rgba(229,216,197,0.32)' },
  pokerReviewTitle: { flex: 1, color: '#302B26', fontFamily: 'serif', fontSize: 12, fontWeight: '600', paddingRight: 12 },
  pokerReviewAmount: { width: 70, fontSize: 12, textAlign: 'right' },
  pokerOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(25,22,19,0.58)', paddingHorizontal: 28 },
  pokerPopup: { width: '100%', maxWidth: 390, backgroundColor: '#FFFDF8', borderColor: '#D7CABC', borderWidth: 0.7, paddingBottom: 23, paddingHorizontal: 22, paddingTop: 24, shadowColor: '#1A1714', shadowOffset: { width: 0, height: 9 }, shadowOpacity: 0.25, shadowRadius: 18, elevation: 12 },
  pokerPopupText: { color: '#302B26', fontFamily: 'serif', fontSize: 14, lineHeight: 24 },
  pokerPopupClose: { alignSelf: 'flex-end', marginTop: 19, paddingHorizontal: 2, paddingVertical: 3 },
  pokerPopupCloseText: { color: '#7C5D47', fontFamily: 'serif', fontSize: 13, fontWeight: '800' },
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
