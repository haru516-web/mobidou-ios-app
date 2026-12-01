import React, { useState } from 'react';
import { LICENSES_TEXT } from '../data/licenses';
import { playSfx, useAudioSettings } from '../services/audio';
import { Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SerialModal as Modal } from './SerialModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from './AppImage';
import { BRUSH, Button, C, Icon, Section } from '../components';
import { sourceLabel } from '../services/steps';
import { SERVER_URL } from '../services/server';
import { setNotificationsEnabled, setOmikujiReminder, useNotificationSetting, useOmikujiReminder } from '../services/notifications';
import type { useJourney } from '../services/useJourney';
import { WashiArt, WashiPressable } from './Washi';
import { tourPickerSections, type TourSelection } from '../data/featureTour';
import { WashiSwitch } from './WashiSwitch';
import { PagedBody } from './PagedBody';
import { Close, M, Meta } from './ModalParts';
import { RestoreButton } from './RestoreButton';

const SETTINGS_BACKGROUND = require('../../assets/ui-washi/settings/settings-bg.webp');

type InfoKind = 'privacy' | 'about' | 'licenses';

const INFO_TITLE: Record<InfoKind, string> = { privacy: 'プライバシーとデータ', about: 'もび道について', licenses: 'ライセンス' };

const INFO_BODY: Record<InfoKind, string> = {
  licenses: LICENSES_TEXT,
  privacy: 'もび道は、今日の歩数・集めた御朱印・選んだモビー・ふれあい回数・設定を端末内に保存します。\n\n広告、アクセス解析、GPSの利用、ヘルスケアへの書き込みはありません。匿名のIDで、購入・木札・ガチャの記録や年齢の区分をサーバーに送ります。フレンドを使う場合は表示名・メインモビー・フレンド関係、チームに参加する場合はチーム情報、通報・ブロックを行う場合はその情報も送ります。\n\nAppleでサインインすると、機種変更の引き継ぎのために、歩数の合計・日ごとの歩数・御朱印・モビー・設定をサーバーへ保存します。Appleとつながなくても、イベントにチームで出発した場合は、日ごとの歩数の合計をチームの集計のために送ります。歩数は広告や分析には使いません。\n\n引き継ぎは設定のアカウント管理から行えます。アプリを削除するだけではサーバーの情報は消えません。サーバーの情報も消す場合は、アカウント管理の「アカウントを削除する」を使ってください。歩数アクセスはiPhoneの設定からいつでも変更できます。詳しい送信内容と保存期間は、ウェブのプライバシーポリシーをご確認ください。',
  about: 'もび道（もびどう）は、モビーと歩いて架空の御朱印を集めるアプリです。\n\n巡礼は、日常の場所から特別な場所へ移動し、道中の祈りや記録を経て日常へ戻る旅。もび道では、神域参詣・山岳修行・札所周回・観音巡礼・七願掛け・物語の聖地巡礼という6つの旅の型から選べます。\n\n各地点は社・宮・寺・観音堂などの参拝先として設計し、参拝後に境内の授与所で御朱印を授かります。登場する社・宮・地名・御朱印はすべて、もびの世界の創作です。実在の宗教施設や実際の参拝・授与品とは関係ありません。\n\n歩数は1日単位で、端末の現地時間に合わせて切り替わります。御朱印は順番に解放され、最後まで歩き切ると結願証・称号・専用の結願印を授かります。\n\n歩きながらの画面操作は立ち止まって。体調に合わせて、無理なく楽しんでください。',
};

type Props = {
  visible: boolean;
  /** True while the account sheet is on top; the settings state must survive it. */
  accountOpen: boolean;
  journey: ReturnType<typeof useJourney>;
  onShow: () => void;
  onDismiss: () => void;
  onClose: () => void;
  onOpenAccount: () => void;
  onToggleDemo: () => void;
  /** Whether the gacha tab is on the bar; its part of the tour is offered only then. */
  gacha: boolean;
  onStartTour: (selection: TourSelection) => void;
  /** Whether this device is linked to an Apple ID (null: not known yet). */
  appleLinked?: boolean | null;
  onRestore: () => void | Promise<void>;
};

export function SettingsModal({ visible, accountOpen, journey, onShow, onDismiss, onClose, onOpenAccount, onToggleDemo, gacha, onStartTour, appleLinked = null, onRestore }: Props) {
  const { height: windowHeight } = useWindowDimensions();
  const { data } = journey;
  const audio = useAudioSettings();
  const notificationSetting = useNotificationSetting();
  const omikujiReminder = useOmikujiReminder();
  const [info, setInfo] = useState<InfoKind | null>(null);
  const [tourPicker, setTourPicker] = useState(false);
  const [confirmDiscardBackup, setConfirmDiscardBackup] = useState(false);
  const [confirmDevReset, setConfirmDevReset] = useState(false);

  const close = () => { setInfo(null); setTourPicker(false); onClose(); };
  const startTour = (selection: TourSelection) => { setTourPicker(false); onStartTour(selection); };

  return <Modal visible={visible} onShow={() => { playSfx('sfx_open'); onShow(); }} onDismiss={() => { if (!accountOpen) { setInfo(null); onDismiss(); } }} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
    <SafeAreaView style={M.modal}>
      <Image accessible={false} source={SETTINGS_BACKGROUND} contentFit="cover" pointerEvents="none" style={StyleSheet.absoluteFill} />
      <View style={M.modalHeader}><Text style={M.modalTitle}>設定</Text><Close onPress={close} /></View>
      {!!journey.error && <View style={M.error}><Text style={M.errorText}>{journey.error}</Text></View>}
      <ScrollView style={S.content} contentContainerStyle={S.scrollContent} showsVerticalScrollIndicator={false}>
        {!!journey.corruptedBackup && <View key="backup">
          <Section title="読み込めなかった記録" />
          <View style={S.card}>
            <WashiArt />
            <Text style={M.settingHelp}>以前の記録を読み込めなかったため、端末内に退避しています。お問い合わせや手作業での復旧に使えるよう、内容を表示してコピーできます。</Text>
            <TextInput accessibilityLabel="退避した記録。長押ししてすべて選択しコピー" value={journey.corruptedBackup} editable={false} multiline selectTextOnFocus textAlignVertical="top" style={S.backupText} />
            {confirmDiscardBackup
              ? <>
                <Text style={M.settingHelp}>削除すると元に戻せません。削除しますか？</Text>
                <Button title="退避した記録を削除する" onPress={() => { void journey.discardCorruptedBackup(); setConfirmDiscardBackup(false); }} />
                <Button title="やめる" secondary onPress={() => setConfirmDiscardBackup(false)} style={{ marginTop: 10 }} />
              </>
              : <Button title="退避した記録を削除" secondary onPress={() => setConfirmDiscardBackup(true)} style={{ marginTop: 10 }} />}
          </View>
        </View>}
        <View key="account">
          <Section title="アカウント" />
          <View style={S.card}>
            <WashiArt />
            <Meta icon="person-circle-outline" text={appleLinked ? "Apple IDと連携済み · この端末にも保存" : "未ログイン · この端末に保存"} />
            <Text style={M.settingHelp}>{appleLinked ? "Apple IDとつながっています。機種変更のときは、新しい端末で同じApple IDでサインインすると引き継げます。" : "ログインやクラウド同期は未設定です。アカウント画面からログイン状況を確認し、別の端末へ記録を引き継げます。"}</Text>
            <Button title="アカウント管理" icon="person-circle-outline" onPress={onOpenAccount} />
          </View>
        </View>
        <View key="purchases">
          <Section title="購入の復元" />
          <View style={S.card}>
            <WashiArt />
            <Text style={M.settingHelp}>契約中のプラスプランや、受け取りが終わっていない購入を、App Storeに確認して反映します。使い終わった木札は戻りません。</Text>
            <RestoreButton onRestore={onRestore} />
          </View>
        </View>
        <View key="steps">
          <Section title="歩数のつながり" />
          <View style={S.card}>
            <WashiArt />
            <Meta icon="footsteps-outline" text={sourceLabel[data.source]} />
            <Text style={M.settingHelp}>{data.source === 'healthkit' ? 'ヘルスケアの当日歩数を読み取ります。0歩のままの場合は、ヘルスケアの共有設定をご確認ください。読み取り権限の拒否はアプリから判別できません。' : data.source === 'motion' ? 'Expo Goではモーションとフィットネスから読み取ります。HealthKitはiOSの開発ビルドで利用できます。' : 'iPhoneで歩数を連携すると、今日の歩数で御朱印を集められます。'}</Text>
            {data.source === 'none' && <Button title="歩数を連携する" disabled={journey.busy} onPress={() => void journey.connect()} />}
            {Platform.OS === 'ios' && <Button title="iPhoneの設定をひらく" secondary onPress={() => void Linking.openSettings().catch(() => {})} style={{ marginTop: 10 }} />}
          </View>
        </View>
        <ScrollView key="haptics" horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[S.row, { gap: 20, paddingVertical: 4 }]} accessibilityLabel="音と振動。横にスクロールして設定">
          {(['bgm', 'sfx'] as const).map(kind => {
            const label = kind === 'bgm' ? 'BGM' : '効果音';
            const enabled = kind === 'bgm' ? audio.bgmEnabled : audio.sfxEnabled;
            const volume = kind === 'bgm' ? audio.bgmVolume : audio.sfxVolume;
            const change = (delta: number) => audio.update(kind === 'bgm' ? { bgmVolume: Math.round(Math.max(0, Math.min(1, volume + delta)) * 10) / 10 } : { sfxVolume: Math.round(Math.max(0, Math.min(1, volume + delta)) * 10) / 10 });
            return <View key={kind} style={{ width: 148, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={S.label}>{label}</Text><WashiSwitch value={enabled} accessibilityLabel={label} onValueChange={value => audio.update(kind === 'bgm' ? { bgmEnabled: value } : { sfxEnabled: value })} /></View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <WashiPressable plate="pill" accessibilityRole="button" accessibilityLabel={`${label}音量を下げる`} onPress={() => change(-.1)} hitSlop={4}><Text style={{ paddingHorizontal: 12, color: C.ink }}>−</Text></WashiPressable>
                <Text accessibilityLabel={`${label}音量 ${Math.round(volume * 100)}パーセント`} style={{ color: C.ink }}>{Math.round(volume * 100)}%</Text>
                <WashiPressable plate="pill" accessibilityRole="button" accessibilityLabel={`${label}音量を上げる`} onPress={() => change(.1)} hitSlop={4}><Text style={{ paddingHorizontal: 12, color: C.ink }}>＋</Text></WashiPressable>
              </View>
            </View>;
          })}
          <View style={{ width: 180, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={S.label}>ふれあいの振動</Text><WashiSwitch accessibilityLabel="ふれあいの振動" value={data.haptics} onValueChange={journey.toggleHaptics} /></View>
          <View style={{ width: 180, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={S.label}>お知らせの通知</Text><WashiSwitch accessibilityLabel="お知らせの通知（チームの申請・フレンドの申請・歩数のお知らせ）" value={notificationSetting === 'on'} onValueChange={value => void setNotificationsEnabled(value)} /></View>
          <View style={{ width: 180, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={S.label}>毎朝のおみくじ</Text><WashiSwitch accessibilityLabel="毎朝8時のおみくじのお知らせ" value={omikujiReminder} onValueChange={value => void setOmikujiReminder(value)} /></View>
        </ScrollView>
        {/* The trial book is for development builds; a release build only shows it to leave a trial that was already started. */}
        {(__DEV__ || data.demo) && <View key="demo">
          <Section title="もび道を体験" />
          <Text style={M.settingHelp}>体験用の御朱印帳で、お散歩と授与演出を試せます。本番の記録には影響しません。</Text>
          <Button title={data.demo ? '体験を終えて実記録にもどる' : '体験モードをはじめる'} secondary onPress={onToggleDemo} />
        </View>}
        <View key="tutorial">
          <Section title="チュートリアル" />
          <Text style={M.settingHelp}>各画面の使い方を、もう一度ゆっくり見られます。</Text>
          <Button title="チュートリアルを見る" icon="help-circle-outline" secondary onPress={() => setTourPicker(true)} />
        </View>
        {__DEV__ && <View key="dev">
          <Section title="開発用" />
          <Text style={M.settingHelp}>開発ビルドだけの項目です。端末の記録をすべて消して、最初から始め直します。</Text>
          <Button title="ガチャ木札を5枚もらう" secondary onPress={() => journey.grantTickets(5)} style={{ marginBottom: 10 }} />
          {confirmDevReset
            ? <>
              <Text style={M.settingHelp}>この端末の記録がすべて消えます。よろしいですか？</Text>
              <Button title="消して最初からやり直す" onPress={() => void journey.devResetAll()} />
              <Button title="やめる" secondary onPress={() => setConfirmDevReset(false)} style={{ marginTop: 10 }} />
            </>
            : <Button title="記録を消して最初から" secondary onPress={() => setConfirmDevReset(true)} />}
        </View>}
        <View key="about">
          <Section title="このアプリについて" />
          <Button title="プライバシーとデータ" secondary onPress={() => setInfo('privacy')} />
          <Button title="プライバシーポリシー（ウェブ）" secondary onPress={() => void Linking.openURL(`${SERVER_URL}/privacy`).catch(() => {})} style={{ marginTop: 10 }} />
          <Button title="特定商取引法に基づく表記" secondary onPress={() => void Linking.openURL(`${SERVER_URL}/legal`).catch(() => {})} style={{ marginTop: 10 }} />
          <Button title="サポート・お問い合わせ" secondary onPress={() => void Linking.openURL(`${SERVER_URL}/support`).catch(() => {})} style={{ marginTop: 10 }} />
          <Button title="もび道について・利用上の案内" secondary onPress={() => setInfo('about')} style={{ marginTop: 10 }} />
          <Button title="ライセンス" secondary onPress={() => setInfo('licenses')} style={{ marginTop: 10 }} />
          <Text style={S.footerNote}>{'もび道（もびどう） 1.0.0\n今日の一歩に、小さなご縁を。'}</Text>
        </View>
      </ScrollView>
      {tourPicker && <View style={S.infoBackdrop}>
        <View style={S.infoCard}>
          <WashiArt />
          <Text style={M.modalTitle}>チュートリアル</Text>
          <View style={S.tourList}>
            <WashiPressable artwork={false} accessibilityRole="button" accessibilityLabel="すべて。ホームから順に、すべての機能を見る" onPress={() => startTour('all')} style={S.tourRow}>
              <Icon name="sparkles-outline" size={24} color={C.red} />
              <View style={S.tourText}><Text style={S.tourName}>すべて</Text><Text style={S.tourSummary}>ホームから順に、すべての機能</Text></View>
              <Icon name="chevron-forward" size={18} color="#9A9081" />
            </WashiPressable>
            {tourPickerSections({ gacha }).map(section => <WashiPressable key={section.id} artwork={false} accessibilityRole="button" accessibilityLabel={`${section.title}。${section.summary}`} onPress={() => startTour(section.id)} style={S.tourRow}>
              <Icon name={section.icon as React.ComponentProps<typeof Icon>['name']} size={24} color={C.red} />
              <View style={S.tourText}><Text style={S.tourName}>{section.title}</Text><Text style={S.tourSummary}>{section.summary}</Text></View>
              <Icon name="chevron-forward" size={18} color="#9A9081" />
            </WashiPressable>)}
          </View>
          <Button title="とじる" secondary onPress={() => setTourPicker(false)} />
        </View>
      </View>}
      {!!info && <View style={S.infoBackdrop}>
        <View style={S.infoCard}>
          <WashiArt />
          <Text style={M.modalTitle}>{INFO_TITLE[info]}</Text>
          <View style={{ height: Math.min(430, windowHeight * .5) }}>
            <PagedBody gap={14}>{INFO_BODY[info].split('\n\n').map((paragraph, index) => <Text key={index} style={S.infoText}>{paragraph}</Text>)}</PagedBody>
          </View>
          <Button title="とじる" onPress={() => setInfo(null)} />
        </View>
      </View>}
    </SafeAreaView>
  </Modal>;
}

const S = StyleSheet.create({
  content: { flex: 1, paddingHorizontal: 24, paddingTop: 8 },
  scrollContent: { gap: 14, paddingBottom: 24 },
  card: { padding: 14 },
  backupText: { minHeight: 90, maxHeight: 160, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, fontSize: 12, lineHeight: 15, color: C.ink, backgroundColor: '#FFFFFF' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', borderBottomWidth: 1, borderColor: C.line, paddingVertical: 12 },
  label: { color: C.ink, fontFamily: BRUSH, fontSize: 15 },
  footerNote: { marginTop: 25, textAlign: 'center', color: '#9A9081', fontSize: 12, lineHeight: 19 },
  infoBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: '#2B241AB0', justifyContent: 'center', alignItems: 'center', padding: 24 },
  infoCard: { width: '100%', maxWidth: 420, padding: 28, gap: 20 },
  tourList: { gap: 4 },
  tourRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: C.line },
  tourText: { flex: 1 },
  tourName: { color: C.ink, fontFamily: BRUSH, fontSize: 16 },
  tourSummary: { color: '#726653', fontSize: 11.5, lineHeight: 17 },
  infoText: { fontSize: 13, lineHeight: 24, color: '#726653' },
});
