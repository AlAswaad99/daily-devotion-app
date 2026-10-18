import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native'
import { RevealScrollView } from '../../src/components/RevealScrollView'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useProfile } from '../../src/lib/profile'
import {
  completeDay, getCompletion, getDay, getReflections, localStreak, saveReflection, type LocalDay,
} from '../../src/data/repository'
import { PaperBackdrop } from '../../src/components/Backdrop'
import { ElfieCard } from '../../src/components/ElfieCard'
import { Icon } from '../../src/components/Icon'
import { PrimaryButton } from '../../src/components/PrimaryButton'
import { SyncNotice } from '../../src/components/SyncNotice'
import { ReflectionField } from '../../src/components/ReflectionField'
import { StreakMomentView } from '../../src/components/StreakMomentView'
import { BackButton, Body, Kicker, PaperCard, Title } from '../../src/components/ui'
import { fonts, theme, themedStyles } from '../../src/lib/theme'
import { useScheme } from '../../src/lib/theme-provider'
import { log } from '../../src/lib/log'
import { streakMoment, type StreakMoment } from '../../src/lib/streak-view'

/** The reading page's checkpoint key; the finished day no longer needs it. */
const progressKey = (dayId: string) => `abide.reading.${dayId}`

/**
 * Where a devotion ends: a few words about it, then Finish.
 *
 * This used to be a box in the middle of the reading page, which made writing feel like
 * part of reading and finishing feel like an afterthought. Now the reading page ends in one
 * button, and this is the page it opens — one question, one field, one action.
 *
 * Writing is never a condition. The field can stay empty and Finish still completes the
 * day, exactly as "Done" did. The text autosaves as it is typed, like every other
 * reflection, and Finish saves whatever is there once more before it records the day, so
 * nothing typed in the last second is lost.
 *
 * The reading page hands over what only it knows — seconds on the page, how far down it
 * went, and whether the member already said they were finishing early — as route params,
 * because the completion is recorded here. When the day is already complete this page is
 * "Edit reflection" and Finish only saves.
 */
export default function FinishDevotion() {
  useScheme()
  const { id, seconds, depth, early } = useLocalSearchParams<{
    id: string
    seconds?: string
    depth?: string
    early?: string
  }>()
  const { language, t, refresh, profile, streak, today } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const f = fonts(language)

  const [day, setDay] = useState<LocalDay | null>(null)
  const [initial, setInitial] = useState('')
  const [text, setText] = useState('')
  const [alreadyDone, setAlreadyDone] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Elfie's "well done", shown once the day has been recorded. */
  const [celebrating, setCelebrating] = useState(false)
  /** When the day added to the streak, the bigger celebration that shows instead. */
  const [moment, setMoment] = useState<StreakMoment | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [row, written, done] = await Promise.all([
        getDay(id),
        getReflections(id),
        getCompletion(id),
      ])
      if (cancelled) return
      const own = written.find((r) => r.question_ordinal === 0)?.body ?? ''
      setDay(row)
      setInitial(own)
      setText(own)
      setAlreadyDone(done !== null)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  /** Both this page and the reading page sit on top of wherever the member came from. */
  const leave = useCallback(() => router.dismiss(2), [router])

  const finish = useCallback(async () => {
    if (!day) return
    setSaving(true)
    setError(null)
    try {
      // Only write when there is something to write or something to replace, so an empty
      // page does not queue an empty reflection.
      if (text.trim() !== initial.trim()) await saveReflection(day.id, 0, text.trim())

      if (!alreadyDone) {
        await completeDay({
          id: day.id,
          scheduledDate: day.scheduled_date,
          readingSeconds: Number(seconds) || 0,
          scrollDepth: Number(depth) || 0,
          confirmedEarly: early === '1',
        })
        await AsyncStorage.removeItem(progressKey(day.id))
        await refresh()
        // What the streak was and is, for the moment: a day that adds to it gets the full
        // celebration, one read late or on a day that changes nothing gets Elfie's word.
        const after = profile ? await localStreak(profile.joined_on) : null
        setMoment(streakMoment(streak, after))
      }
      if (alreadyDone) {
        leave()
        return
      }
      // A day just finished gets a word from Elfie; the card's button is what leaves.
      setSaving(false)
      setCelebrating(true)
    } catch (e) {
      log.error('finish', 'could not finish the devotion', e)
      // The reason is in the log. The member needs to know their words are safe and what to do.
      setError(t('finishFailed'))
      setSaving(false)
    }
  }, [day, text, initial, alreadyDone, seconds, depth, early, refresh, leave, profile, streak, t])

  if (loading) {
    return (
      <View style={styles.centered}>
        <PaperBackdrop />
        <ActivityIndicator color={theme.color.accent} />
      </View>
    )
  }
  if (!day) {
    return (
      <View style={styles.centered}>
        <PaperBackdrop />
        <Text style={styles.error}>{t('noDevotionToday')}</Text>
      </View>
    )
  }

  const topic = language === 'am' ? day.topic_am : day.topic_en
  /*
   * A day read after its own date is marked read everywhere, but the streak does not take it.
   * Saying "today's devotion finished" over that would be a small lie, and the streak would
   * quietly not move; so the card says what happened and what still counts.
   */
  const readLate = today !== null && day.scheduled_date < today

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <PaperBackdrop />
      <RevealScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top, paddingBottom: insets.bottom + 40 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} label={t('back')} />
          <Kicker language={language} style={styles.headerKicker}>
            {alreadyDone ? t('editReflection').toUpperCase() : t('finishKicker')}
          </Kicker>
        </View>

        <View style={styles.body}>
          <Title language={language} size={38} accessibilityRole="header">
            {t('finishTitle')}
          </Title>
          <Text style={[styles.topic, { fontFamily: f.uiMedium }]} numberOfLines={2}>
            {topic}
          </Text>
          <Body language={language} size={15.5} colour={theme.color.inkSecondary} style={styles.lede}>
            {t('finishLede')}
          </Body>

          <PaperCard style={styles.card} lift="none">
            <View style={styles.promptRow}>
              <View style={styles.promptIcon}>
                <Icon name="reflect" size={17} colour={theme.color.accentDeep} />
              </View>
              <Body language={language} size={17} colour={theme.color.inkBody} style={styles.prompt}>
                {t('genericReflectQ')}
              </Body>
            </View>
            <ReflectionField
              value={initial}
              onSave={(body) => saveReflection(day.id, 0, body)}
              onTextChange={setText}
            />
          </PaperCard>

          {error !== null && <Text style={styles.error}>{error}</Text>}

          <SyncNotice tone="paper" style={styles.sync} />

          <View style={styles.footer}>
            <PrimaryButton
              language={language}
              label={alreadyDone ? t('updateReflectionBtn') : t('finishDevotion')}
              arrow={!alreadyDone}
              glow={false}
              busy={saving}
              onPress={() => void finish()}
            />
          </View>
        </View>
      </RevealScrollView>

      <StreakMomentView moment={celebrating ? moment : null} language={language} onClose={leave} />

      <ElfieCard
        visible={celebrating && moment === null}
        language={language}
        mood="pleased"
        title={readLate ? t('elfieLateTitle') : t('elfieDoneTitle')}
        body={readLate ? t('elfieLateBody') : t('elfieDoneBody')}
        primary={{ label: t('elfieDoneContinue'), onPress: leave }}
        onClose={leave}
      />
    </KeyboardAvoidingView>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: 130 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  headerKicker: { flex: 1 },

  body: { paddingHorizontal: 26, paddingTop: 4 },
  topic: { marginTop: 8, fontSize: 14, color: theme.color.accentDeep },
  lede: { marginTop: 14 },

  card: { marginTop: 24, paddingVertical: 18, paddingHorizontal: 18, gap: 14 },
  promptRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  promptIcon: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: theme.color.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prompt: { flex: 1 },

  sync: { marginTop: 18 },
  footer: { marginTop: 26 },
  error: { marginTop: 16, color: theme.color.danger, textAlign: 'center' },
}))
