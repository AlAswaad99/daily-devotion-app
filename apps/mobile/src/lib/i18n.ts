import type { Language, PartOfDay } from '@abide/domain'

/**
 * UI strings. Content strings (topics, purposes, prayers) are not here — they come
 * from the database as paired _en/_am columns with no fallback chain, so a missing
 * translation is caught before publish rather than degrading silently in the app.
 */
const strings = {
  appName: { en: 'Elfegn', am: 'እልፍኝ' },

  todayGreeting: { en: 'Good morning', am: 'እንደምን አደርክ' },
  /* Upper-cased: it is the ink card's kicker, and Ethiopic has no case to transform. */
  todaysDevotion: { en: "TODAY'S DEVOTION", am: 'የዛሬ ጥሞና' },
  alreadyDone: { en: 'Done for today', am: 'ለዛሬ ተጠናቋል' },
  comingSoon: { en: 'Coming soon', am: 'በቅርቡ' },
  comingSoonBody: {
    en: 'This round has finished. The next one has not been published yet — your streak is paused until it starts, and nothing is lost. If you think that is wrong, check your connection and try again.',
    am: 'ይህ ዙር ተጠናቋል። ቀጣዩ ገና አልታተመም — ተከታታይህ ዙሩ እስኪጀምር ድረስ ያርፋል፤ ምንም አልጠፋም። ስህተት ይመስልሃል ብለህ ካሰብክ፣ ግንኙነትህን አረጋግጠህ እንደገና ሞክር።',
  },
  noDevotionToday: { en: 'No devotion scheduled today', am: 'ዛሬ የታቀደ ጥናት የለም' },
  dayLocked: { en: 'This day isn’t open yet.', am: 'ይህ ቀን ገና አልተከፈተም።' },

  read: { en: 'Read', am: 'አንብብ' },
  continueReading: { en: 'Continue', am: 'ቀጥል' },
  done: { en: 'Done', am: 'ተጠናቀቀ' },
  completed: { en: 'Completed', am: 'ተጠናቋል' },

  passage: { en: 'Passage', am: 'ክፍል' },
  keyVerses: { en: 'Key verses', am: 'ቁልፍ ጥቅሶች' },
  crossReferences: { en: 'Cross references', am: 'ተዛማጅ ጥቅሶች' },
  prayer: { en: 'Prayer', am: 'ጸሎት' },
  purpose: { en: 'Purpose', am: 'ዓላማ' },
  summaryQuestions: { en: 'Summary questions', am: 'ማጠቃለያ ጥያቄዎች' },

  finishedAlready: { en: 'Finished already?', am: 'በዚህ ፈጥነህ ጨርሰሃል?' },
  finishedAlreadyBody: {
    en: "You've been here {seconds} seconds. You can mark it done anyway.",
    am: 'እዚህ የቆየኸው {seconds} ሰከንድ ነው። ለማንኛውም እንደተጠናቀቀ ማድረግ ትችላለህ።',
  },
  markDone: { en: 'Mark it done', am: 'እንደተጠናቀቀ አድርግ' },

  /* Elfie is the mascot — a girl, and the voice of these two cards. */
  elfieEarlyTitle: { en: 'Finished already?', am: 'ፈጥነህ ጨርሰሃል?' },
  elfieEarlyBody: {
    en: "You've been here {seconds} seconds, and Elfie thinks there may be more waiting for you in today's reading. Stay a little longer, or finish if you're done.",
    am: 'እዚህ የቆየኸው {seconds} ሰከንድ ነው፤ ኤልፊ በዛሬው ንባብ ውስጥ የሚጠብቅህ ተጨማሪ ነገር ያለ ይመስላታል። ትንሽ ቆይ፣ ወይም ጨርሰህ ከሆነ ጨርስ።',
  },
  elfieStay: { en: 'Keep reading', am: 'ማንበብ ቀጥል' },
  elfieFinishAnyway: { en: 'Finish anyway', am: 'ለማንኛውም ጨርስ' },
  elfieDoneTitle: { en: 'Well done!', am: 'ጥሩ ሰርተሃል!' },
  elfieDoneBody: {
    en: "That's today's devotion finished. Elfie will be here tomorrow.",
    am: 'የዛሬው ጥሞና ተጠናቋል። ኤልፊ ነገ እዚህ ትጠብቅሃለች።',
  },
  elfieLateTitle: { en: 'Marked as read', am: 'እንደተነበበ ተመዝግቧል' },
  elfieLateBody: {
    en: 'Days read after their date don’t add to your streak. Today’s devotion will.',
    am: 'ከቀኑ በኋላ የሚነበቡ ቀናት ወደ ተከታታይህ አይጨመሩም። የዛሬው ጥሞና ግን ይጨመራል።',
  },
  finishFailed: {
    en: 'Couldn’t save just now. Nothing you wrote is lost — try Finish again.',
    am: 'አሁን ማስቀመጥ አልተቻለም። የጻፍከው ምንም አልጠፋም — ጨርስን እንደገና ሞክር።',
  },
  noteNotSaved: { en: 'Not saved yet — trying again', am: 'ገና አልተቀመጠም — እንደገና እየሞከረ ነው' },
  focusNextRead: { en: 'Read today’s devotion →', am: 'የዛሬውን ጥሞና አንብብ →' },
  elfieDoneContinue: { en: 'Continue', am: 'ቀጥል' },
  keepReading: { en: 'Keep reading', am: 'ማንበብ ቀጥል' },

  streak: { en: 'Streak', am: 'ተከታታይ' },
  currentStreak: { en: 'Current', am: 'አሁን' },
  bestStreak: { en: 'Best', am: 'ከፍተኛ' },
  totalDays: { en: 'Total days', am: 'ጠቅላላ ቀናት' },
  streakDays: { en: '{count} days', am: '{count} ቀናት' },
  dayNumber: { en: 'Day {n}', am: 'ቀን {n}' },
  noStreakYet: { en: 'Start today', am: 'ዛሬ ጀምር' },

  repaired: { en: 'Restored', am: 'ተመልሷል' },
  backfilled: { en: 'Read late', am: 'ዘግይቶ የተነበበ' },
  missed: { en: 'Missed', am: 'ያመለጠ' },
  beforeYouJoined: { en: 'Before you joined', am: 'ከመቀላቀልህ በፊት' },

  language: { en: 'Language', am: 'ቋንቋ' },
  english: { en: 'English', am: 'እንግሊዝኛ' },
  amharic: { en: 'Amharic', am: 'አማርኛ' },
  whenDoYouRead: { en: 'When do you read?', am: 'መቼ ታነባለህ?' },
  morning: { en: 'Morning', am: 'ጠዋት' },
  afternoon: { en: 'Afternoon', am: 'ከሰዓት' },
  evening: { en: 'Evening', am: 'ማታ' },
  night: { en: 'Night', am: 'ሌሊት' },
  continueLabel: { en: 'Continue', am: 'ቀጥል' },
  welcome: { en: 'Welcome', am: 'እንኳን ደህና መጣህ' },

  signIn: { en: 'Sign in', am: 'ግባ' },
  signInSubtitle: { en: 'Welcome back.', am: 'እንኳን ደህና ተመለስክ።' },
  phoneNumber: { en: 'Phone number', am: 'ስልክ ቁጥር' },
  sendCode: { en: 'Send code', am: 'ኮድ ላክ' },
  invalidPhone: {
    en: 'Enter a full phone number, with country code.',
    am: 'ሙሉ ስልክ ቁጥር ከሀገር ኮድ ጋር ያስገቡ።',
  },
  enterOtpTitle: { en: 'Enter the code', am: 'ኮዱን ያስገቡ' },
  otpSentTo: {
    en: 'Sent by Telegram to {phone}.',
    am: 'ኮዱ በቴሌግራም ወደ {phone} ተልኳል።',
  },
  resendCode: { en: 'Resend code', am: 'ኮድ እንደገና ላክ' },
  pasteFromClipboard: { en: 'Paste', am: 'ለጥፍ' },
  pasteCode: { en: 'Paste {code}', am: '{code} ለጥፍ' },
  pasteNothingFound: { en: 'No code found on the clipboard.', am: 'በቅንጥብ ሰሌዳው ላይ ኮድ አልተገኘም።' },
  tourSkip: { en: 'Skip', am: 'ዝለል' },
  tourNext: { en: 'Next', am: 'ቀጣይ' },
  tourStart: { en: 'Let\u2019s begin', am: 'እንጀምር' },
  tour1Title: { en: 'Hi, I\u2019m Elfie', am: 'ሰላም፣ እኔ ኤልፊ ነኝ' },
  tour1Body: {
    en: 'I\u2019ll keep you company on the way. A few minutes each day, set apart, with God\u2019s word.',
    am: 'በጉዞህ አብሬህ እሆናለሁ። በየቀኑ ጥቂት ደቂቃዎች፣ ለእግዚአብሔር ቃል የተለዩ።',
  },
  tour2Title: { en: 'One short devotion a day', am: 'በየቀኑ አጭር ጥሞና' },
  tour2Body: {
    en: 'Read it, sit with the verse, then write what stayed with you. You can add notes of your own beside it.',
    am: 'አንብበው፣ በጥቅሱ ላይ አሰላስል፣ ከዚያም ልብህ ላይ የቀረውን ጻፍ። ከጎኑ የራስህን ማስታወሻዎች ማከል ትችላለህ።',
  },
  tour3Title: { en: 'Keep the streak going', am: 'ተከታታይነትህን ጠብቅ' },
  tour3Body: {
    en: 'Read seven days in a row to light your streak. After that, a shield can cover a day you miss \u2014 and I\u2019ll cheer every time you finish.',
    am: 'ተከታታይነትህን ለማብራት ሰባት ቀን በተከታታይ አንብብ። ከዚያ በኋላ አንድ ቀን ብታጣ ጋሻ ሊሸፍነው ይችላል — በጨረስክ ቁጥር አበረታሃለሁ።',
  },
  tour4Title: { en: 'The Bible, notes and prayer', am: 'መጽሐፍ ቅዱስ፣ ማስታወሻ እና ጸሎት' },
  tour4Body: {
    en: 'Read the Bible here, highlight in colours and note any verse, and use the prayer timer when you want to be still.',
    am: 'መጽሐፍ ቅዱስን እዚህ አንብብ፣ በቀለማት አድምቅ፣ በማንኛውም ጥቅስ ላይ ማስታወሻ ጻፍ፣ ዝም ማለት ስትፈልግ የጸሎት ሰዓት ቆጣሪውን ተጠቀም።',
  },
  tourReplay: { en: 'Meet Elfie again', am: 'ኤልፊን እንደገና አግኝ' },
  tourReplaySub: { en: 'Replay the short tour of the app', am: 'የመተግበሪያውን አጭር ጉብኝት እንደገና ተመልከት' },
  privacyLeadersSee: {
    en: 'Your ministry\u2019s leaders can see when you finish a devotion and how long you read. They can never see what you write \u2014 your reflections and notes are private to you.',
    am: 'የአገልግሎትህ መሪዎች ጥሞናን መቼ እንደምትጨርስ እና ለምን ያህል ጊዜ እንደምታነብ ማየት ይችላሉ። የምትጽፈውን ግን ፈጽሞ ማየት አይችሉም — ማሰላሰሎችህ እና ማስታወሻዎችህ ላንተ ብቻ ናቸው።',
  },
  widgetStreak: { en: 'day streak', am: 'ተከታታይ ቀን' },
  widgetToday: { en: 'TODAY', am: 'ዛሬ' },
  widgetDone: { en: 'Done', am: 'ተጠናቋል' },
  widgetRead: { en: 'Tap to read', am: 'ለማንበብ ንካ' },
  widgetBuilding: { en: 'of 7 days', am: 'ከ7 ቀናት' },
  widgetHeld: { en: 'on hold', am: 'ቆሟል' },
  widgetStale: { en: 'Open Elfegn for today\u2019s devotion', am: 'የዛሬውን ጥሞና ለማየት እልፍኝን ክፈት' },
  alarmTitle: { en: 'Time for your devotion', am: 'የጥሞና ጊዜህ ነው' },
  alarmBody: { en: '{name}, today\u2019s devotion is waiting for you.', am: '{name}፣ የዛሬው ጥሞና ይጠብቅሃል።' },
  alarmBodyPlain: { en: 'Today\u2019s devotion is waiting for you.', am: 'የዛሬው ጥሞና ይጠብቅሃል።' },
  alarmOpen: { en: 'Open devotion', am: 'ጥሞናውን ክፈት' },
  alarmSnooze: { en: 'Snooze', am: 'አሸልብ' },
  alarmDismiss: { en: 'Dismiss', am: 'አቁም' },
  alarmSetting: { en: 'Ring like an alarm', am: 'እንደ ማንቂያ ደውል' },
  alarmSettingHelp: {
    en: 'At the start of your devotion time the phone rings until you open the devotion, snooze or dismiss it. It stays quiet on a day you have already read.',
    am: 'በጥሞና ጊዜህ መጀመሪያ ስልኩ ጥሞናውን እስክትከፍት፣ እስክታሸልብ ወይም እስክታቆም ድረስ ይደውላል። ባነበብክበት ቀን ዝም ይላል።',
  },
  alarmSnoozeFor: { en: 'Snooze for', am: 'የማሸለቢያ ጊዜ' },
  alarmMinutes: { en: '{n} min', am: '{n} ደቂቃ' },
  alarmAllowExact: { en: 'Allow exact alarms', am: 'ትክክለኛ ሰዓት ፍቀድ' },
  alarmAllowExactHelp: {
    en: 'Android needs your permission to ring at the exact minute. Tap to open the setting.',
    am: 'አንድሮይድ በትክክለኛው ደቂቃ እንዲደውል ፈቃድህን ይፈልጋል። ቅንብሩን ለመክፈት ንካ።',
  },
  alarmAllowScreen: { en: 'Allow the alarm over the lock screen', am: 'ማንቂያው በመቆለፊያ ገጹ ላይ እንዲታይ ፍቀድ' },
  alarmAllowScreenHelp: {
    en: 'So the alarm can appear with its buttons while the phone is locked. Tap to open the setting.',
    am: 'ስልኩ ተቆልፎ ሳለ ማንቂያው ከአዝራሮቹ ጋር እንዲታይ። ቅንብሩን ለመክፈት ንካ።',
  },
  alarmNeedsNotifications: {
    en: 'Notifications are switched off for this app, so the alarm cannot show. Turn them on in the phone\u2019s settings.',
    am: 'ለዚህ መተግበሪያ ማሳወቂያዎች ጠፍተዋል፤ ማንቂያው ሊታይ አይችልም። በስልኩ ቅንብር ውስጥ አብራቸው።',
  },
  alarmTest: { en: 'Test the alarm (rings in 5 seconds)', am: 'ማንቂያውን ሞክር (በ5 ሰከንድ ይደውላል)' },
  segReflections: { en: 'Reflections', am: 'ማሰላሰሎች' },
  segNotes: { en: 'Notes', am: 'ማስታወሻዎች' },
  notesCount: { en: '{count} notes', am: '{count} ማስታወሻዎች' },
  notesCountOne: { en: '1 note', am: '1 ማስታወሻ' },
  searchNotes: { en: 'Search your notes', am: 'ማስታወሻዎችህን ፈልግ' },
  noNotesYet: {
    en: 'Notes you write on a verse, or on anything at all, are kept here — in folders you make.',
    am: 'በአንድ ጥቅስ ላይ ወይም በማንኛውም ነገር ላይ የምትጽፋቸው ማስታወሻዎች እዚህ ይቀመጣሉ — በምትፈጥራቸው አቃፊዎች ውስጥ።',
  },
  noNotesInFolder: { en: 'Nothing in this folder yet.', am: 'በዚህ አቃፊ ውስጥ ገና ምንም የለም።' },
  addNote: { en: 'Add a note', am: 'ማስታወሻ ጨምር' },
  /* Where a note is when it has no folder of its own. */
  folderOthers: { en: 'Others', am: 'ሌሎች' },
  folderBack: { en: 'Folders', am: 'አቃፊዎች' },
  folderEmpty: { en: 'Empty', am: 'ባዶ' },
  filterType: { en: 'Type', am: 'ዓይነት' },
  typeAll: { en: 'All', am: 'ሁሉም' },
  typeVerse: { en: 'On a verse', am: 'በጥቅስ ላይ' },
  typeCustom: { en: 'My own', am: 'የራሴ' },
  folderNew: { en: 'New folder', am: 'አዲስ አቃፊ' },
  folderRename: { en: 'Rename folder', am: 'አቃፊውን ሰይም' },
  folderDelete: { en: 'Delete folder', am: 'አቃፊውን አጥፋ' },
  folderEdit: { en: 'Edit folder', am: 'አቃፊን አርም' },
  folderNamePlaceholder: { en: 'Folder name', am: 'የአቃፊ ስም' },
  folderNameEmpty: { en: 'Give the folder a name.', am: 'ለአቃፊው ስም ስጠው።' },
  folderNameTaken: { en: 'You already have a folder with that name.', am: 'ይህ ስም ያለው አቃፊ አለህ።' },
  folderCreate: { en: 'Create', am: 'ፍጠር' },
  folderSave: { en: 'Save', am: 'አስቀምጥ' },
  deleteFolderTitle: { en: 'Delete “{name}”?', am: '«{name}» ይጥፋ?' },
  deleteFolderBody: {
    en: 'There are {count} notes in it. What should happen to them?',
    am: 'በውስጡ {count} ማስታወሻዎች አሉ። ምን ይሁኑ?',
  },
  deleteFolderBodyOne: {
    en: 'There is 1 note in it. What should happen to it?',
    am: 'በውስጡ 1 ማስታወሻ አለ። ምን ይሁን?',
  },
  deleteFolderEmpty: { en: 'The folder is empty.', am: 'አቃፊው ባዶ ነው።' },
  deleteFolderMove: { en: 'Move notes to Others', am: 'ማስታወሻዎቹን ወደ ሌሎች አንቀሳቅስ' },
  deleteFolderAll: { en: 'Delete folder and notes', am: 'አቃፊውን እና ማስታወሻዎቹን አጥፋ' },
  noteKickerVerse: { en: 'VERSE NOTE', am: 'የጥቅስ ማስታወሻ' },
  noteKickerDevotion: { en: 'DEVOTION NOTE', am: 'የጥሞና ማስታወሻ' },
  noteKickerCustom: { en: 'NOTE', am: 'ማስታወሻ' },
  noteFolderLabel: { en: 'Folder', am: 'አቃፊ' },
  notePlaceholder: { en: 'Write a note…', am: 'ማስታወሻ ጻፍ…' },
  noteDelete: { en: 'Delete note', am: 'ማስታወሻውን አጥፋ' },
  noteDeleteTitle: { en: 'Delete this note?', am: 'ይህ ማስታወሻ ይጥፋ?' },
  noteDeleteBody: { en: 'You can undo it for a few seconds afterwards.', am: 'ከዚያ በኋላ ለጥቂት ሴኮንዶች መመለስ ትችላለህ።' },
  notesDeleteTitle: { en: 'Delete {count} notes?', am: '{count} ማስታወሻዎች ይጥፉ?' },
  reflectionDeleteTitle: { en: 'Delete this reflection?', am: 'ይህ ማሰላሰል ይጥፋ?' },
  noteDeleted: { en: 'Note deleted', am: 'ማስታወሻው ጠፍቷል' },
  notesDeleted: { en: '{count} notes deleted', am: '{count} ማስታወሻዎች ጠፍተዋል' },
  reflectionDeleted: { en: 'Reflection deleted', am: 'ማሰላሰሉ ጠፍቷል' },
  undo: { en: 'Undo', am: 'መልስ' },
  noteMove: { en: 'Move to folder', am: 'ወደ አቃፊ አንቀሳቅስ' },
  noteMovedTo: { en: 'Moved to {folder}', am: 'ወደ {folder} ተንቀሳቅሷል' },
  noteSelect: { en: 'Select', am: 'ምረጥ' },
  noteSelectedCount: { en: '{count} selected', am: '{count} ተመርጧል' },
  noteReadInBible: { en: 'Read in the Bible', am: 'በመጽሐፍ ቅዱስ አንብብ' },
  noteRelatedDevotions: { en: 'Devotions on this passage', am: 'በዚህ ክፍል ላይ ያሉ ጥሞናዎች' },
  noteRelatedVerseNotes: { en: 'Your verse notes on this passage', am: 'በዚህ ክፍል ላይ ያሉ የጥቅስ ማስታወሻዎችህ' },
  noteForDevotion: { en: 'On the devotion', am: 'በጥሞናው ላይ' },
  noteMissing: { en: 'This note is no longer here.', am: 'ይህ ማስታወሻ የለም።' },
  verseAddNote: { en: 'Add note', am: 'ማስታወሻ ጨምር' },
  verseOpenNote: { en: 'Open note', am: 'ማስታወሻ ክፈት' },
  verseHighlight: { en: 'Highlight', am: 'አድምቅ' },
  colourYellow: { en: 'Yellow highlight', am: 'ቢጫ ማድመቂያ' },
  colourGreen: { en: 'Green highlight', am: 'አረንጓዴ ማድመቂያ' },
  colourBlue: { en: 'Blue highlight', am: 'ሰማያዊ ማድመቂያ' },
  colourPink: { en: 'Pink highlight', am: 'ሮዝ ማድመቂያ' },
  colourPurple: { en: 'Purple highlight', am: 'ወይን ጠጅ ማድመቂያ' },
  verseUnhighlight: { en: 'Remove highlight', am: 'ማድመቁን አንሳ' },
  verseSelectionClear: { en: 'Clear', am: 'አጽዳ' },
  verseNotesOn: { en: 'Notes on this verse', am: 'በዚህ ጥቅስ ላይ ያሉ ማስታወሻዎች' },
  verseNoteMarker: { en: 'Note on this verse', am: 'በዚህ ጥቅስ ላይ ማስታወሻ' },
  devotionNotesTitle: { en: 'Your notes', am: 'ማስታወሻዎችህ' },
  devotionNoteAdd: { en: 'Add a note', am: 'ማስታወሻ ጨምር' },
  devotionNoteOnReflection: { en: 'Reflection', am: 'ማሰላሰል' },
  seriesGroupCount: { en: '{count} written', am: '{count} ተጽፏል' },
  roundName: { en: 'Round {round}', am: 'ዙር {round}' },
  phaseRoundName: { en: 'Phase {phase} · Round {round}', am: 'ምዕራፍ {phase} · ዙር {round}' },
  editorBold: { en: 'Bold', am: 'ደማቅ' },
  editorItalic: { en: 'Italic', am: 'ሰያፍ' },
  editorUnderline: { en: 'Underline', am: 'ስር ማስመር' },
  editorBullets: { en: 'Bulleted list', am: 'የነጥብ ዝርዝር' },
  editorNumbers: { en: 'Numbered list', am: 'የቁጥር ዝርዝር' },
  editorHeading: { en: 'Heading', am: 'ርዕስ' },
  editorQuote: { en: 'Quote', am: 'ጥቅስ' },
  otpUseNewest: {
    en: 'Codes expire quickly and only the newest one works — tap Resend and use the code in the latest Telegram message.',
    am: 'ኮዶች በፍጥነት ጊዜያቸው ያልፋል፤ የሚሰራው አዲሱ ብቻ ነው — «ኮድ እንደገና ላክ» ን ተጫን እና በመጨረሻው የቴሌግራም መልእክት ያለውን ኮድ ተጠቀም።',
  },
  needsConnection: {
    en: 'This needs a connection. Turn on mobile data or Wi-Fi, then try again.',
    am: 'ይህ ግንኙነት ያስፈልገዋል። የሞባይል ዳታ ወይም ዋይፋይ አብርተህ እንደገና ሞክር።',
  },
  invalidOtp: {
    en: 'That code is wrong or has expired.',
    am: 'ይህ ኮድ የተሳሳተ ወይም ጊዜው ያለፈበት ነው።',
  },
  changePhoneNumber: { en: 'Use a different number', am: 'ሌላ ቁጥር ተጠቀም' },
  activateTelegramTitle: { en: 'Get your code by Telegram', am: 'ኮድዎን በቴሌግራም ያግኙ' },
  activateTelegramBody: {
    en: 'Open Telegram and tap Start, so we have somewhere to send your sign-in code.',
    am: 'ኮድ የምንልክበት ቦታ እንዲኖረን Telegramን ከፍተው Start የሚለውን ይንኩ።',
  },
  openTelegram: { en: 'Open Telegram', am: 'Telegramን ክፈት' },
  checkAgain: { en: 'I did this — check again', am: 'ጨርሻለሁ — እንደገና አረጋግጥ' },
  stillNotActivated: {
    en: 'We still don’t see it. Open Telegram, make sure you tapped Start, then try again.',
    am: 'አሁንም አላገኘነውም። Telegramን ከፍተው Start መንካትዎን አረጋግጠው እንደገና ይሞክሩ።',
  },
  waitingToSync: {
    en: '{count} saved on this phone, waiting for a connection',
    am: '{count} በዚህ ስልክ ተቀምጧል፣ ግንኙነት እየጠበቀ ነው',
  },
  syncOverdueTitle: { en: 'Some of your changes are still on this phone', am: 'አንዳንድ ለውጦችህ አሁንም በዚህ ስልክ ላይ ናቸው' },
  syncOverdueBody: {
    en: 'They haven’t reached the server for {days} days. Turn on your mobile data or Wi-Fi and sync, so nothing is lost if you change phones.',
    am: 'ለ{days} ቀናት ወደ አገልጋዩ አልደረሱም። ስልክ ብትቀይር እንዳይጠፉ የሞባይል ዳታህን ወይም ዋይፋይህን አብርተህ አመሳስል።',
  },
  syncOverdueAction: { en: 'Sync now', am: 'አሁን አመሳስል' },
  syncOverdueBusy: { en: 'Syncing…', am: 'በማመሳሰል ላይ…' },
  syncOverdueOffline: {
    en: 'No connection yet. Turn on your mobile data or Wi-Fi, then try again.',
    am: 'ገና ግንኙነት የለም። የሞባይል ዳታህን ወይም ዋይፋይህን አብርተህ እንደገና ሞክር።',
  },
  syncOverdueDone: { en: 'All synced. Thank you.', am: 'ሁሉም ተመሳስሏል። አመሰግናለሁ።' },
  syncOverdueFailed: {
    en: 'Couldn’t finish syncing. Your changes are still safe on this phone — try again in a moment.',
    am: 'ማመሳሰሉን መጨረስ አልተቻለም። ለውጦችህ አሁንም በዚህ ስልክ ላይ ደህና ናቸው — ጥቂት ቆይተህ እንደገና ሞክር።',
  },
  /* The full-screen ask at startup, when something is left that only a connection can fix. */
  connectTitle: { en: 'Connect for a moment', am: 'ለአፍታ ተገናኝ' },
  connectBody: {
    en: 'Everything you’ve read and written is safe on this phone. Turn on mobile data or Wi-Fi for a minute so it can catch up.',
    am: 'ያነበብከውና የጻፍከው ሁሉ በዚህ ስልክ ላይ ደህና ነው። እንዲያደርስ ለአንድ ደቂቃ የሞባይል ዳታ ወይም ዋይፋይ አብራ።',
  },
  connectReasonSession: { en: 'Your sign-in needs renewing.', am: 'መግቢያህ መታደስ አለበት።' },
  connectReasonUnsent: {
    en: 'Changes from {days} days ago are still waiting to be saved.',
    am: 'ከ{days} ቀን በፊት የተደረጉ ለውጦች ገና አልተቀመጡም።',
  },
  connectReasonEmpty: { en: 'The study hasn’t finished downloading yet.', am: 'ጥናቱ ገና ሙሉ በሙሉ አልወረደም።' },
  connectDone: { en: 'All set. You’re up to date.', am: 'ሁሉም ተጠናቋል። ወቅታዊ ነህ።' },
  signinTitle: { en: 'Sign in again', am: 'እንደገና ግባ' },
  signinBody: {
    en: 'Your sign-in has ended. Your notes and reading are safe on this phone — sign in again, with a connection, and they will carry on where you left off.',
    am: 'መግቢያህ አብቅቷል። ማስታወሻዎችህና ንባብህ በዚህ ስልክ ላይ ደህና ናቸው — ግንኙነት ኖሮህ እንደገና ስትገባ ካቆምክበት ይቀጥላሉ።',
  },
  signinAction: { en: 'Sign in', am: 'ግባ' },
  syncStuckOne: {
    en: '1 thing couldn’t reach the server. It’s still safe on this phone.',
    am: '1 ነገር ወደ አገልጋዩ መድረስ አልቻለም። አሁንም በዚህ ስልክ ላይ ደህና ነው።',
  },
  syncStuckMany: {
    en: '{count} things couldn’t reach the server. They’re still safe on this phone.',
    am: '{count} ነገሮች ወደ አገልጋዩ መድረስ አልቻሉም። አሁንም በዚህ ስልክ ላይ ደህና ናቸው።',
  },
  offline: { en: 'Offline', am: 'ከመስመር ውጭ' },
  shieldTitle: { en: 'STREAK SHIELDS', am: 'የተከታታይ ጋሻዎች' },
  shieldLeft: { en: '{left} of {total} left', am: 'ከ{total} ውስጥ {left} ቀርተዋል' },
  shieldCovers: { en: 'Each shield covers one missed day.', am: 'እያንዳንዱ ጋሻ አንድ ያመለጠ ቀን ይሸፍናል።' },
  shieldLocked: {
    en: 'Read 7 days in a row to earn {total} shields for this round.',
    am: '{total} ጋሻዎችን ለዚህ ዙር ለማግኘት 7 ቀናት በተከታታይ አንብብ።',
  },
  shieldInfoLabel: { en: 'How shields work', am: 'ጋሻዎች እንዴት ይሠራሉ' },
  shieldInfo1: {
    en: 'Each round gives you shields: 15% of its days, rounded up. This round has {days} days, so {total} shields.',
    am: 'እያንዳንዱ ዙር ጋሻዎችን ይሰጥሃል፦ ከቀናቱ 15% (ወደ ላይ ተጠጋግቶ)። ይህ ዙር {days} ቀናት አሉት፣ ስለዚህ {total} ጋሻዎች።',
  },
  shieldInfo2: {
    en: 'You earn them once you have read 7 days in a row in the round.',
    am: 'በዙሩ ውስጥ 7 ቀናት በተከታታይ ካነበብህ በኋላ ታገኛቸዋለህ።',
  },
  shieldInfo3: {
    en: 'A shield covers one day you missed, and that day counts toward your streak.',
    am: 'አንድ ጋሻ አንድ ያመለጠህን ቀን ይሸፍናል፣ ያ ቀንም ወደ ተከታታይህ ይቆጠራል።',
  },
  shieldInfo4: {
    en: 'When you miss days, your streak waits on hold for as long as your shields can cover every missed day. Use them now, or read on and use them later.',
    am: 'ቀናት ሲያመልጡህ፣ ጋሻዎችህ ያመለጡትን ሁሉ መሸፈን እስከቻሉ ድረስ ተከታታይህ ቆሞ ይጠብቃል። አሁን ተጠቀማቸው፣ ወይም እያነበብክ በኋላ ተጠቀማቸው።',
  },
  shieldInfo5: {
    en: 'Shields you do not use stay behind when the round ends. The next round gives you a fresh set.',
    am: 'ያልተጠቀምካቸው ጋሻዎች ዙሩ ሲያበቃ ይቀራሉ። ቀጣዩ ዙር አዲስ ስብስብ ይሰጥሃል።',
  },
  shieldInfoClose: { en: 'Got it', am: 'ገባኝ' },
  holdTitle: { en: 'Your {number}-day streak is on hold', am: 'የ{number} ቀን ተከታታይህ ቆሟል' },
  holdBody: { en: 'You missed {missedText}. Shields can save it.', am: '{missed} ቀን አምልጠዋል። ጋሻዎች ሊያድኑት ይችላሉ።' },
  holdUseOne: { en: 'Use 1 shield to save it', am: 'ለማዳን 1 ጋሻ ተጠቀም' },
  holdUseMany: { en: 'Use {cost} shields to save it', am: 'ለማዳን {cost} ጋሻዎችን ተጠቀም' },
  holdAfter: { en: '{after} left afterwards \u00b7 becomes a {to}-day streak', am: 'ከዚያ በኋላ {after} ይቀራሉ \u00b7 የ{to} ቀን ተከታታይ ይሆናል' },
  holdBanner: { en: 'Your {number}-day streak is on hold', am: 'የ{number} ቀን ተከታታይህ ቆሟል' },
  holdBannerAction: { en: 'Save it', am: 'አድነው' },
  confirmTitle: { en: 'Save your {number}-day streak?', am: 'የ{number} ቀን ተከታታይህን ታድናለህ?' },
  confirmBodyOne: {
    en: 'This uses 1 of your {left} shields to cover the day you missed. Your streak becomes {to} days.',
    am: 'ያመለጠህን ቀን ለመሸፈን ከ{left} ጋሻዎችህ 1 ይጠቀማል። ተከታታይህ {to} ቀናት ይሆናል።',
  },
  confirmBodyMany: {
    en: 'This uses {cost} of your {left} shields to cover the {cost} days you missed. Your streak becomes {to} days.',
    am: 'ያመለጡህን {cost} ቀናት ለመሸፈን ከ{left} ጋሻዎችህ {cost} ይጠቀማል። ተከታታይህ {to} ቀናት ይሆናል።',
  },
  confirmUse: { en: 'Use shields', am: 'ጋሻዎችን ተጠቀም' },
  confirmNot: { en: 'Not now', am: 'አሁን አይደለም' },
  restoring: { en: 'Saving your streak\u2026', am: 'ተከታታይህን በማዳን ላይ\u2026' },
  restoreNeedsConnection: {
    en: 'Using shields needs a connection, because the server counts them. It will be offered again when you are back online.',
    am: 'ጋሻዎችን መጠቀም ግንኙነት ያስፈልገዋል፣ ምክንያቱም የሚቆጥራቸው አገልጋዩ ነው። እንደገና ስትገናኝ ይቀርባል።',
  },
  restoreCouldNotReach: {
    en: 'Could not reach the server. Nothing was changed — try again when you have a connection.',
    am: 'አገልጋዩን ማግኘት አልተቻለም። ምንም አልተለወጠም — ግንኙነት ሲኖርህ እንደገና ሞክር።',
  },
  restoreNothing: {
    en: 'There is nothing to save right now.',
    am: 'አሁን የሚድን ምንም ነገር የለም።',
  },
  buildingTitle: { en: 'BUILDING YOUR STREAK', am: 'ተከታታይህን በመገንባት ላይ' },
  buildingOf: { en: '{run} of 7', am: '{run} ከ7' },
  momentContinue: { en: 'Continue', am: 'ቀጥል' },
  momentBuildingTitle: { en: 'Day {run} of 7', am: 'ቀን {run} ከ7' },
  momentBuildingBody: {
    en: '{more} in a row lights your streak.',
    am: 'ተከታታይህን ለማብራት {left} ተጨማሪ ቀናት በተከታታይ አንብብ።',
  },
  momentUnlockedTitle: { en: 'Streak unlocked!', am: 'ተከታታይ ተከፈተ!' },
  momentUnlockedBody: {
    en: 'Seven days in a row. This round now gives you {total} shields \u2014 one for each missed day you want to cover.',
    am: 'ሰባት ቀን በተከታታይ። ይህ ዙር አሁን {total} ጋሻዎችን ይሰጥሃል — ለእያንዳንዱ ለመሸፈን ለምትፈልገው ያመለጠ ቀን አንድ።',
  },
  momentStreakTitle: { en: 'Day {count}!', am: 'ቀን {count}!' },
  momentStreakBody: {
    en: 'Your streak grows to {count}. Keep the fire burning.',
    am: 'ተከታታይህ ወደ {count} አደገ። እሳቱ እንዲነድ አድርግ።',
  },
  momentMilestoneTitle: { en: '{count} days!', am: '{count} ቀናት!' },
  momentMilestoneBody: {
    en: 'A {count}-day streak. I am so proud of you.',
    am: 'የ{count} ቀን ተከታታይ። በአንተ በጣም ኮርቻለሁ።',
  },
  momentRestoredTitle: { en: 'Streak saved', am: 'ተከታታዩ ዳነ' },
  momentRestoredBody: {
    en: 'Your streak is back at {count} days. {remaining} shields left this round.',
    am: 'ተከታታይህ ወደ {count} ቀናት ተመልሷል። በዚህ ዙር {remaining} ጋሻዎች ቀርተዋል።',
  },
  notSyncedYet: { en: 'Not synced yet', am: 'ገና አልተመሳሰለም' },
  notSyncedYetBody: {
    en: "This phone has not reached the server yet, so it does not know what today's devotion is.",
    am: 'ይህ ስልክ ገና ወደ አገልጋዩ አልደረሰም፣ ስለዚህ የዛሬው ጥናት ምን እንደሆነ አያውቅም።',
  },
  todayNotArrived: { en: 'Today’s devotion hasn’t reached this phone yet', am: 'የዛሬው ጥሞና ገና ወደዚህ ስልክ አልደረሰም' },
  todayNotArrivedBody: {
    en: 'Connect for a moment to download it. Reading it any time today still counts toward your streak.',
    am: 'ለአፍታ ከኢንተርኔት ጋር ተገናኝ። ዛሬ በማንኛውም ሰዓት ብታነበው ለተከታታይህ ይቆጠራል።',
  },
  loadFailedTitle: { en: 'Something went wrong here', am: 'እዚህ የሆነ ችግር ተፈጥሯል' },
  loadFailedBody: {
    en: 'Your reading and notes are safe on this phone. Try again, and if it keeps happening, restart the app.',
    am: 'ንባብህና ማስታወሻዎችህ በዚህ ስልክ ላይ ደህና ናቸው። እንደገና ሞክር፤ ከቀጠለ መተግበሪያውን ዳግም አስነሳ።',
  },
  noContentYet: { en: 'Nothing downloaded yet', am: 'ገና ምንም አልወረደም' },
  noContentYetBody: {
    en: 'This phone has not managed to download the study yet. Check your connection and try again.',
    am: 'ይህ ስልክ ጥናቱን ገና ማውረድ አልቻለም። ግንኙነትህን አረጋግጠህ እንደገና ሞክር።',
  },
  devotionsTab: { en: 'Devotions', am: 'ጥናቶች' },
  reflectTab: { en: 'Reflect', am: 'ማስታወሻ' },
  bibleTab: { en: 'Bible', am: 'መጽሐፍ ቅዱስ' },

  focusIntro: {
    en: 'A set time to pray. Notifications are silenced while it runs.',
    am: 'ለጸሎት የተወሰነ ጊዜ። በሚሄድበት ጊዜ ማሳወቂያዎች ጸጥ ይላሉ።',
  },
  focusBegin: { en: 'Begin', am: 'ጀምር' },
  focusEnd: { en: 'End', am: 'ጨርስ' },
  focusDone: { en: 'Prayed', am: 'ጸለይህ' },
  focusMinutes: { en: 'minutes', am: 'ደቂቃ' },
  focusLast30: { en: 'Last 30 days', am: 'ያለፉት 30 ቀናት' },
  focusUninterrupted: { en: 'Undisturbed.', am: 'ሳትቋረጥ።' },
  /* Counted, stated, and left there. A mirror, not a scold. */
  focusSteppedAway: { en: 'Stepped away', am: 'ወጣህ' },
  focusAllowTitle: { en: 'Silence notifications while you pray', am: 'በምትጸልይበት ጊዜ ማሳወቂያዎችን ጸጥ አድርግ' },
  focusAllowBody: {
    en: 'Android asks for this once, on its own settings screen. Without it the timer still works, but your phone may ring.',
    am: 'አንድሮይድ ይህን አንድ ጊዜ በራሱ የቅንብር ገጽ ይጠይቃል። ያለ እሱ ሰዓት ቆጣሪው ይሰራል፣ ግን ስልክህ ሊደውል ይችላል።',
  },
  focusAllowAction: { en: 'Open settings', am: 'ቅንብሮችን ክፈት' },
  focusWillSilence: {
    en: 'Notifications will be silenced for {n} min. Your priority contacts can still reach you.',
    am: 'ማሳወቂያዎች ለ{n} ደቂቃ ጸጥ ይላሉ። ቅድሚያ የሰጠሃቸው ሰዎች አሁንም ሊደውሉልህ ይችላሉ።',
  },
  focusWillNotSilence: { en: 'Notifications will stay on.', am: 'ማሳወቂያዎች እንደ ነበሩ ይቆያሉ።' },
  focusIosTitle: { en: 'Want quiet?', am: 'ጸጥታ ትፈልጋለህ?' },
  focusIosBody: {
    en: 'iPhone doesn’t let apps turn on Do Not Disturb. Before you begin, swipe down for Control Center and tap Focus.',
    am: 'አይፎን መተግበሪያዎች “አትረብሽ”ን እንዲያበሩ አይፈቅድም። ከመጀመርህ በፊት ወደ ታች ጎትተህ የቁጥጥር ማዕከሉን ክፈትና ትኩረትን ንካ።',
  },
  focusEndTitle: { en: 'End now?', am: 'አሁን ይቁም?' },
  focusEndBody: {
    en: 'You prayed {time}. That’s saved either way.',
    am: '{time} ጸልየሃል። በሁለቱም መንገድ ይቀመጣል።',
  },
  focusKeepPraying: { en: 'Keep praying', am: 'መጸለይ ቀጥል' },
  focusStartOver: { en: 'Start over', am: 'እንደገና ጀምር' },
  focusServiceTitle: { en: 'Praying', am: 'በጸሎት ላይ' },
  focusServiceSilenced: { en: 'Notifications are silenced', am: 'ማሳወቂያዎች ጸጥ ብለዋል' },
  focusServicePlain: { en: 'Prayer in progress', am: 'ጸሎት በሂደት ላይ' },
  focusDoneNoticeTitle: { en: 'Your time of prayer is complete', am: 'የጸሎት ጊዜህ ተጠናቅቋል' },
  focusDoneNoticeBody: {
    en: '{n} minutes. Notifications are back to normal.',
    am: '{n} ደቂቃ። ማሳወቂያዎች ወደ ነበሩበት ተመልሰዋል።',
  },
  remindersBlockedTitle: { en: 'Reminders can’t reach you', am: 'ማስታወሻዎች ሊደርሱህ አይችሉም' },
  remindersBlockedBody: {
    en: 'Notifications are turned off for Elfegn on this phone, so your daily reminder won’t arrive.',
    am: 'በዚህ ስልክ ላይ ለእልፍኝ ማሳወቂያዎች ጠፍተዋል፣ ስለዚህ የዕለት ማስታወሻህ አይደርስህም።',
  },
  remindersBlockedAction: { en: 'Turn on in settings', am: 'በቅንብሮች ውስጥ አብራ' },
  remindersAskTitle: { en: 'Allow reminders', am: 'ማስታወሻዎችን ፍቀድ' },
  remindersAskBody: {
    en: 'Elfegn needs your OK before it can send your daily reminder.',
    am: 'የዕለት ማስታወሻህን ለመላክ እልፍኝ ፈቃድህን ይፈልጋል።',
  },
  remindersAskAction: { en: 'Allow', am: 'ፍቀድ' },
  batteryHintTitle: { en: 'Reminder not arriving on time?', am: 'ማስታወሻው በሰዓቱ አይደርስም?' },
  batteryHintBody: {
    en: 'Some phones stop apps in the background to save battery. Open Elfegn’s settings and set Battery to “Unrestricted”.',
    am: 'አንዳንድ ስልኮች ባትሪ ለመቆጠብ ከበስተጀርባ ያሉ መተግበሪያዎችን ያቆማሉ። የእልፍኝን ቅንብሮች ከፍተህ ባትሪን “ያልተገደበ” አድርግ።',
  },
  focusStuckTitle: { en: 'Your phone is still on silent', am: 'ስልክህ አሁንም ጸጥ ብሏል' },
  focusStuckBody: {
    en: 'Elfegn can no longer turn Do Not Disturb off for you. Swipe down from the top of the screen and turn it off from there.',
    am: 'እልፍኝ “አትረብሽ”ን ከእንግዲህ ሊያጠፋልህ አይችልም። ከማያው አናት ወደ ታች ጎትተህ ከዚያ አጥፋው።',
  },
  focusRestoredTitle: { en: 'Notifications are back', am: 'ማሳወቂያዎች ተመልሰዋል' },
  focusRestored: {
    en: 'A previous session left notifications silenced. They are back on now.',
    am: 'ቀደም ያለ ክፍለ ጊዜ ማሳወቂያዎችን ጸጥ አድርጎ ነበር። አሁን ተመልሰዋል።',
  },
  focusHistory: { en: 'Focus history', am: 'የጸሎት ታሪክ' },
  focusSessions: { en: 'Sessions', am: 'ክፍለ ጊዜዎች' },
  focusHistoryEmpty: {
    en: 'Nothing logged yet — your sessions will show up here.',
    am: 'እስካሁን የተመዘገበ ነገር የለም — ክፍለ ጊዜዎችህ እዚህ ይታያሉ።',
  },

  readerSearch: { en: 'Search the Bible', am: 'መጽሐፍ ቅዱስን ፈልግ' },
  readerTextSize: { en: 'Text size', am: 'የጽሑፍ መጠን' },
  readerBookmark: { en: 'Bookmark this chapter', am: 'ይህን ምዕራፍ ምልክት አድርግ' },
  readerUnbookmark: { en: 'Remove bookmark', am: 'ምልክቱን አንሳ' },
  streakLabel: { en: 'Streak', am: 'ተከታታይ' },
  readerNoResults: { en: 'Nothing found', am: 'ምንም አልተገኘም' },
  sScopeTitle: { en: 'Search in', am: 'የት ፈልግ' },
  sScopeAll: { en: 'Whole Bible', am: 'መላው መጽሐፍ ቅዱስ' },
  sScopeOld: { en: 'Old Testament', am: 'ብሉይ ኪዳን' },
  sScopeNew: { en: 'New Testament', am: 'አዲስ ኪዳን' },
  sScopeBook: { en: 'One book\u2026', am: 'አንድ መጽሐፍ\u2026' },
  sScopeThisBook: { en: '{book} (the book you are in)', am: '{book} (የምትገኝበት መጽሐፍ)' },
  sScopeAnyBook: { en: 'Any book', am: 'ማንኛውም መጽሐፍ' },
  sScopeAllOld: { en: 'All of the Old Testament', am: 'ሁሉም የብሉይ ኪዳን' },
  sScopeAllNew: { en: 'All of the New Testament', am: 'ሁሉም የአዲስ ኪዳን' },
  sBookTitle: { en: 'Which book?', am: 'የትኛው መጽሐፍ?' },
  sModeTitle: { en: 'Match', am: 'አዛምድ' },
  sModeAll: { en: 'All the words', am: 'ሁሉንም ቃላት' },
  sModeAny: { en: 'Any of the words', am: 'ከቃላቱ ማንኛውንም' },
  sModePhrase: { en: 'Exact phrase', am: 'ትክክለኛ ሐረግ' },
  sWhole: { en: 'Whole words', am: 'ሙሉ ቃላት' },
  sFuzzy: { en: 'Forgive typos', am: 'ስህተትን ፍቀድ' },
  sBoth: { en: 'Both Bibles', am: 'ሁለቱም መጽሐፍ ቅዱሶች' },
  sCount: { en: '{count} verses', am: '{count} ጥቅሶች' },
  sCountOne: { en: '1 verse', am: '1 ጥቅስ' },
  sSimilar: { en: 'Nothing as typed, so similar spellings:', am: 'እንደተጻፈ ምንም የለም፣ ስለዚህ ተመሳሳይ ሆሄያት፦' },
  sFailed: { en: 'The search could not be completed. Please try again.', am: 'ፍለጋው አልተጠናቀቀም። እባክህ እንደገና ሞክር።' },
  sMore: { en: 'Loading more\u2026', am: 'ተጨማሪ በመጫን ላይ\u2026' },
  sRecent: { en: 'Recent searches', am: 'የቅርብ ጊዜ ፍለጋዎች' },
  sClear: { en: 'Clear', am: 'አጽዳ' },
  sTip: {
    en: 'Search by word, or switch to Exact phrase to find words together. Typos are forgiven.',
    am: 'በቃል ፈልግ፣ ወይም ቃላትን በአንድነት ለማግኘት ትክክለኛ ሐረግን ምረጥ። ስህተቶች ይታለፋሉ።',
  },
  commentaryTitle: { en: 'Commentary', am: 'ማብራሪያ' },
  commentaryIconLabel: { en: 'Commentary on this chapter', am: 'የዚህ ምዕራፍ ማብራሪያ' },
  commentaryOpen: { en: 'Open commentary', am: 'ማብራሪያውን ክፈት' },
  commentaryEnglishOnly: {
    en: 'English only for now',
    am: 'ለጊዜው በእንግሊዝኛ ብቻ',
  },
  commentaryNone: {
    en: 'There is no commentary on this chapter.',
    am: 'በዚህ ምዕራፍ ላይ ማብራሪያ የለም።',
  },
  commentarySource: {
    en: "Matthew Henry's Concise Commentary on the Whole Bible. Public domain.",
    am: "የማቲው ሄንሪ አጭር የመጽሐፍ ቅዱስ ማብራሪያ። የሕዝብ ንብረት።",
  },
  commentaryBible: { en: 'Bible', am: 'መጽሐፍ ቅዱስ' },
  commentaryChapter: { en: 'Chapter {n}', am: 'ምዕራፍ {n}' },
  commentaryPickBook: { en: 'Which book?', am: 'የትኛው መጽሐፍ?' },
  commentaryPickChapter: { en: 'Which chapter?', am: 'የትኛው ምዕራፍ?' },
  sBookMatches: { en: '{count} matches', am: '{count} ተዛማጆች' },
  readerPrevious: { en: 'Previous', am: 'ቀዳሚ' },
  readerNext: { en: 'Next', am: 'ቀጣይ' },
  /*
   * Not an error message. Until the text is licensed this is what the reader is,
   * so it offers rather than apologises.
   */
  readerElsewhereTitle: { en: 'Read this passage', am: 'ይህን ክፍል አንብብ' },
  readerElsewhereBody: {
    en: 'The Bible text is not included in this version of Elfegn yet. You can open the passage in YouVersion instead.',
    am: 'የመጽሐፍ ቅዱስ ጽሑፍ ገና በዚህ የእልፍኝ ቅጂ ውስጥ አልተካተተም። ክፍሉን በ YouVersion መክፈት ትችላለህ።',
  },
  readerOpenElsewhere: { en: 'Open in YouVersion', am: 'በ YouVersion ክፈት' },
  readerOptions: { en: 'Reader options', am: 'የአንባቢ አማራጮች' },
  readerCompareShort: { en: 'Compare', am: 'አነጻጽር' },
  readerCompare: { en: 'Compare versions', am: 'ቅጂዎችን አነጻጽር' },
  readerCompareUnavailable: {
    en: 'Only one Bible version is on this device right now, so there is nothing yet to compare it with.',
    am: 'በአሁኑ ጊዜ በዚህ መሳሪያ ላይ አንድ የመጽሐፍ ቅዱስ ቅጂ ብቻ አለ፣ ስለዚህ ገና የሚነጻጸርበት ነገር የለም።',
  },
  readerNavigate: { en: 'Navigate', am: 'ማሰስ' },
  readerVersion: { en: 'Bible version', am: 'የመጽሐፍ ቅዱስ ቅጂ' },
  oldTestament: { en: 'Old Testament', am: 'ብሉይ ኪዳን' },
  newTestament: { en: 'New Testament', am: 'ሐዲስ ኪዳን' },
  readerSmaller: { en: 'Smaller', am: 'አነስ ያለ' },
  readerLarger: { en: 'Larger', am: 'ትልቅ' },
  readerChapter: { en: 'Chapter', am: 'ምዕራፍ' },
  readerPreviewSample: {
    en: 'This is how the reading text will look.',
    am: 'ጽሑፉ በንባብ ጊዜ የሚታየው በዚህ መልኩ ነው።',
  },
  focusTab: { en: 'Focus', am: 'ጸሎት' },
  bibleComing: {
    en: 'The in-app Bible reader arrives in a later phase, once permission for the text is granted.',
    am: 'የመጽሐፍ ቅዱስ አንባቢ ለጽሑፉ ፈቃድ ከተገኘ በኋላ በሚቀጥለው ደረጃ ይመጣል።',
  },
  focusComing: {
    en: 'The prayer timer and distraction blocking arrive in a later phase.',
    am: 'የጸሎት ሰዓት ቆጣሪና የትኩረት መጠበቂያ በሚቀጥለው ደረጃ ይመጣሉ።',
  },
  searchDevotions: { en: 'Search devotions', am: 'ጥናቶችን ፈልግ' },
  searchReflections: { en: 'Search what you have written', am: 'የጻፍከውን ፈልግ' },
  noResults: { en: 'Nothing matches', am: 'ምንም አልተገኘም' },
  noReflectionsYet: {
    en: 'Nothing written yet. Anything you write stays private to you.',
    am: 'ገና ምንም አልተጻፈም። የምትጽፈው ሁሉ የአንተ ብቻ ሆኖ ይቆያል።',
  },
  filter_all: { en: 'All', am: 'ሁሉም' },
  filter_completed: { en: 'Completed', am: 'የተጠናቀቁ' },
  filter_unread: { en: 'Unread', am: 'ያልተነበቡ' },
  filter_reflected: { en: 'Reflected', am: 'ማስታወሻ ያላቸው' },
  filter_favourites: { en: 'Favourites', am: 'ተወዳጆች' },
  daysCompleted: { en: '{done} of {total} days', am: 'ከ{total} ቀናት {done}' },
  readItLate: { en: 'can still be read', am: 'አሁንም ሊነበብ ይችላል' },
  yourReflection: { en: 'Your reflection', am: 'ማስታወሻህ' },
  reflectionPlaceholder: {
    en: 'Optional. Only you can read this.',
    am: 'አማራጭ ነው። ይህን አንተ ብቻ ነህ የምታነበው።',
  },
  savedOnThisPhone: { en: 'Saved', am: 'ተቀምጧል' },
  settingsTitle: { en: 'Settings', am: 'ቅንብሮች' },
  notificationsTitle: { en: 'Notifications', am: 'ማሳወቂያዎች' },
  notificationsHelp: {
    en: 'Everything is on unless you turn it off. Whatever you leave on, you will never get more than two reminders in a day.',
    am: 'ካላጠፋኸው በስተቀር ሁሉም በርቷል። የምትተወው ምንም ይሁን፣ በቀን ከሁለት ማስታወሻ በላይ አይደርስህም።',
  },
  notif_daily_reminder: { en: 'Daily reminder', am: 'የዕለት ማስታወሻ' },
  notif_daily_reminder_help: {
    en: 'At the time you chose, if you have not read yet',
    am: 'በመረጥከው ሰዓት፣ ገና ካላነበብክ',
  },
  notif_streak_at_risk: { en: 'Streak at risk', am: 'ተከታታይ አደጋ ላይ' },
  notif_streak_at_risk_help: {
    en: 'In the evening, when today is still unread',
    am: 'ማታ፣ ዛሬ ገና ካልተነበበ',
  },
  notif_streak_lost: { en: 'Streak broken', am: 'ተከታታይ ተቋረጠ' },
  notif_streak_lost_help: { en: 'The morning after', am: 'በማግስቱ ጠዋት' },
  notif_repair_available: { en: 'Shields can save your streak', am: 'ጋሻዎች ተከታታይህን ሊያድኑት ይችላሉ' },
  notif_repair_available_help: {
    en: 'When your streak is on hold and your shields can still save it',
    am: 'ተከታታይህ ሲቆም እና ጋሻዎችህ አሁንም ሊያድኑት ሲችሉ',
  },
  notif_comeback_d3: { en: 'After three quiet days', am: 'ከሦስት ጸጥታ ቀናት በኋላ' },
  notif_comeback_d3_help: { en: 'A gentle nudge', am: 'ረጋ ያለ ማስታወሻ' },
  notif_comeback_d7: { en: 'After a week', am: 'ከአንድ ሳምንት በኋላ' },
  notif_comeback_d7_help: { en: 'A gentle nudge', am: 'ረጋ ያለ ማስታወሻ' },
  notif_milestone: { en: 'Milestones', am: 'ምዕራፎች' },
  notif_milestone_help: { en: 'At 7, 14, 30, 50 and 100 days', am: 'በ7፣ 14፣ 30፣ 50 እና 100 ቀናት' },
  notif_book_complete: { en: 'Finishing a book', am: 'መጽሐፍ ሲጠናቀቅ' },
  notif_book_complete_help: { en: 'When you reach the last day', am: 'የመጨረሻው ቀን ላይ ስትደርስ' },
  notif_round_start: { en: 'A new round', am: 'አዲስ ዙር' },
  notif_round_start_help: { en: 'When the ministry starts a new study', am: 'አገልግሎቱ አዲስ ጥናት ሲጀምር' },
  notif_broadcast: { en: 'Messages from the ministry', am: 'ከአገልግሎቱ መልእክቶች' },
  notif_broadcast_help: { en: 'Sent by your leaders', am: 'በመሪዎችህ የሚላክ' },
  settings: { en: 'Settings', am: 'ቅንብሮች' },
  signOut: { en: 'Sign out', am: 'ውጣ' },
  signOutTitle: { en: 'Sign out?', am: 'ልትወጣ ነው?' },
  signOutBody: {
    en: 'Your reading, reflections and notes are saved to your account, so they’ll be here when you sign back in.',
    am: 'ንባብህ፣ ሐሳቦችህና ማስታወሻዎችህ በመለያህ ውስጥ ተቀምጠዋል፣ ስለዚህ ተመልሰህ ስትገባ እዚሁ ይሆናሉ።',
  },
  signOutPendingOne: {
    en: '1 thing on this phone hasn’t reached the server yet. If you sign out now, it will be lost. Connect first to keep it.',
    am: 'በዚህ ስልክ ላይ ያለ 1 ነገር ገና ወደ አገልጋዩ አልደረሰም። አሁን ከወጣህ ይጠፋል። እንዲቀመጥ መጀመሪያ ተገናኝ።',
  },
  signOutPendingMany: {
    en: '{count} things on this phone haven’t reached the server yet. If you sign out now, they will be lost. Connect first to keep them.',
    am: 'በዚህ ስልክ ላይ ያሉ {count} ነገሮች ገና ወደ አገልጋዩ አልደረሱም። አሁን ከወጣህ ይጠፋሉ። እንዲቀመጡ መጀመሪያ ተገናኝ።',
  },
  signOutStay: { en: 'Stay signed in', am: 'እንደገባሁ ልቆይ' },
  signOutAnyway: { en: 'Sign out anyway', am: 'ለማንኛውም ውጣ' },
  deleteNeedsData: {
    en: 'Deleting your data has to reach the server, so it is removed there too. Turn on your mobile data or Wi-Fi, then try again.',
    am: 'መረጃህን ማጥፋት ከአገልጋዩም እንዲጠፋ ወደ አገልጋዩ መድረስ አለበት። የሞባይል ዳታህን ወይም ዋይፋይህን አብርተህ እንደገና ሞክር።',
  },
  deleteCouldNotReach: {
    en: 'Couldn’t reach the server. Nothing was deleted — try again when you have a connection.',
    am: 'አገልጋዩን ማግኘት አልተቻለም። ምንም አልጠፋም — ግንኙነት ሲኖርህ እንደገና ሞክር።',
  },
  retry: { en: 'Try again', am: 'እንደገና ሞክር' },
  loading: { en: 'Loading', am: 'በመጫን ላይ' },

  /*
   * Onboarding, from the v3 design's own `OB` dictionary. Taken verbatim rather than
   * retranslated: the Amharic there was written for these screens and reads better
   * than a literal rendering of the English would.
   */
  welcomeTagline: {
    en: 'A quiet daily place to stay close to the Vine.',
    am: 'ወደ ወይኑ ግንድ ቅርብ ለመሆን ጸጥ ያለ የዕለት ቦታ።',
  },
  getStarted: { en: 'Get started', am: 'ጀምር' },

  obStep1: { en: 'STEP 1 OF 3', am: 'ደረጃ 1 ከ3' },
  obStep2: { en: 'STEP 2 OF 3', am: 'ደረጃ 2 ከ3' },
  obStep3: { en: 'STEP 3 OF 3', am: 'ደረጃ 3 ከ3' },
  joinTitle: { en: 'Enter your code', am: 'ኮድዎን ያስገቡ' },
  joinSub: {
    en: 'The 6-character code you were given links your devotions and reflections to your account.',
    am: 'የተሰጠዎት የ6 ፊደል ኮድ ጥሞናዎችዎንና ማሰላሰሎችዎን ከመለያዎ ጋር ያገናኛል።',
  },
  codeHint: { en: 'Letters and numbers · Already sent on telegram', am: 'ፊደላትና ቁጥሮች · ቴሌግራም ላይ ተልኳል' },
  codeComplete: { en: 'Code accepted', am: 'ኮድ ተቀባይነት አግኝቷል' },
  continueWord: { en: 'Continue', am: 'ቀጥል' },
  nameTitle: { en: 'What should we call you?', am: 'ማን ብለን እንጥራዎት?' },
  namePlaceholder: { en: 'Your first name', am: 'የመጠሪያ ስምዎ' },
  back: { en: 'Back', am: 'ተመለስ' },
  notifTitle: { en: 'A gentle daily nudge', am: 'ለስላሳ የዕለት ማስታወሻ' },
  notifBody: {
    en: 'One reminder each morning. No streak guilt, no noise — switch it off any time in Settings.',
    am: 'በየጠዋቱ አንድ ማስታወሻ ብቻ። በቅንብሮች ውስጥ በማንኛውም ጊዜ ማጥፋት ይችላሉ።',
  },
  allowReminders: { en: 'Allow reminders', am: 'ማስታወሻ ፍቀድ' },
  notNow: { en: 'Not now', am: 'አሁን አይሆንም' },
  devotionTimeLabel: {
    en: 'DEVOTION TIME · ETHIOPIAN CLOCK',
    am: 'የጥሞና ሰዓት · በኢትዮጵያ ሰዓት አቆጣጠር',
  },
  startsAt: { en: 'Starts at', am: 'ይጀምራል' },
  durationLabel: { en: 'Duration', am: 'ቆይታ' },
  yourDevotionTime: { en: 'Your devotion time', am: 'የጥሞና ሰዓትዎ' },

  everyDay: { en: 'EVERY DAY', am: 'በየቀኑ' },
  justNow: { en: 'now', am: 'አሁን' },
  notifSampleBody: {
    en: "Today's devotion: Abide in the Vine · 4 min",
    am: 'የዛሬ ጥሞና፡ በወይኑ ግንድ ኑሩ · 4 ደቂቃ',
  },
  /*
   * The design hardcodes "Good morning" here, because its preview kicker was fixed to
   * "EVERY MORNING". The window is now whatever the member chose, so the greeting has
   * to follow it — showing "Good morning" to someone who just picked nine at night
   * undermines the one thing a preview is for. Night reuses the evening greeting
   * deliberately: "good night" reads as a farewell, not a hello.
   */
  greetingMorning: { en: 'Good morning', am: 'መልካም ጠዋት' },
  greetingAfternoon: { en: 'Good afternoon', am: 'መልካም ከሰዓት' },
  greetingEvening: { en: 'Good evening', am: 'መልካም ምሽት' },
  greetingNight: { en: 'Good evening', am: 'መልካም ምሽት' },

  settingsKicker: { en: 'SETTINGS', am: 'ቅንብሮች' },
  sectionProfile: { en: 'PROFILE', am: 'መገለጫ' },
  sectionNotifications: { en: 'NOTIFICATIONS', am: 'ማስታወሻዎች' },
  sectionLanguage: { en: 'LANGUAGE', am: 'ቋንቋ' },
  sectionAccount: { en: 'ACCOUNT', am: 'መለያ' },
  disclaimerTitle: { en: 'Set this time apart', am: 'ይህን ጊዜ ለእግዚአብሔር ይለዩ' },
  disclaimerQuiet: {
    en: 'Find a quiet place and give these minutes to God.',
    am: 'ጸጥ ያለ ቦታ ፈልጉ፤ እነዚህን ደቂቃዎች ለእግዚአብሔር ስጡ።',
  },
  disclaimerSilence: {
    en: 'Silence your phone and put away anything that pulls at you.',
    am: 'ስልካችሁን ጸጥ አድርጉ፤ የሚያዘናጉ ነገሮችን አስወግዱ።',
  },
  disclaimerOpen: {
    en: 'Take a breath, and come with an open heart.',
    am: 'ረጋ በሉ፤ በክፍት ልብ ኑ።',
  },
  disclaimerDontShow: { en: "Don't remind me again", am: 'ዳግም አታስታውሰኝ' },
  disclaimerContinue: { en: "I'm ready", am: 'ዝግጁ ነኝ' },
  sectionAbout: { en: 'The devotion', am: 'ጥሞናው' },
  sectionKeyVerse: { en: 'Key verse', am: 'ቁልፍ ጥቅስ' },
  readMore: { en: 'Read more', am: 'ተጨማሪ አንብብ' },
  showLess: { en: 'Show less', am: 'ዝጋ' },
  passageUnavailable: {
    en: "The text of this passage isn't bundled in your language yet.",
    am: 'የዚህ ንባብ ጽሑፍ በቋንቋዎ ገና አልተካተተም።',
  },
  openInBible: { en: 'Open in Bible', am: 'በመጽሐፍ ቅዱስ ክፈት' },
  finishDevotion: { en: 'Finish devotion', am: 'ጥሞናውን ጨርስ' },
  finishKicker: { en: 'FINISH DEVOTION', am: 'ጥሞናውን ጨርስ' },
  finishTitle: { en: 'Before you go', am: 'ከመሄድዎ በፊት' },
  finishLede: {
    en: 'A few words about what God showed you. They stay on your phone and in Reflections, and you can leave this blank.',
    am: 'እግዚአብሔር ያሳየዎትን በጥቂት ቃላት ይጻፉ። በስልክዎ እና በማሰላሰሎች ውስጥ ይቀመጣል፤ ባዶ መተውም ይችላሉ።',
  },
  editReflection: { en: 'Edit reflection', am: 'ማሰላሰልን አርም' },
  presetCustom: { en: 'Custom', am: 'ሌላ' },
  presetTitle: { en: 'Set your own time', am: 'የራስዎን ጊዜ ያዘጋጁ' },
  presetHint: {
    en: 'In minutes. Saved times stay in your list. Hold + or − to jump by five.',
    am: 'በደቂቃ። የተቀመጡ ጊዜያት በዝርዝርዎ ውስጥ ይቆያሉ። በአምስት ለመዝለል + ወይም − ይያዙ።',
  },
  presetSaveUse: { en: 'Save and use', am: 'አስቀምጥና ተጠቀም' },
  presetUseOnce: { en: 'Use once', am: 'አንዴ ብቻ ተጠቀም' },
  presetRemoveTitle: { en: 'Remove {n} min?', am: '{n} ደቂቃ ይወገድ?' },
  presetRemoveBody: { en: 'It will leave your list of times.', am: 'ከጊዜ ዝርዝርዎ ይወጣል።' },
  presetRemove: { en: 'Remove', am: 'አስወግድ' },
  filtersTitle: { en: 'Filters', am: 'ማጣሪያዎች' },
  applyFilters: { en: 'Apply', am: 'ተግብር' },
  resetFilters: { en: 'Reset', am: 'ወደ መጀመሪያው' },
  filterStatus: { en: 'Status', am: 'ሁኔታ' },
  filterWhen: { en: 'When', am: 'መቼ' },
  filterSeries: { en: 'Series', am: 'ተከታታይ' },
  prayNow: { en: 'Pray now', am: 'አሁን ጸልይ' },
  sectionAppearance: { en: 'APPEARANCE', am: 'መልክ' },
  paletteLabel: { en: 'COLOUR THEME', am: 'የቀለም ገጽታ' },
  paletteOlive: { en: 'Olive', am: 'ወይራ' },
  paletteOcean: { en: 'Ocean', am: 'ውቅያኖስ' },
  paletteTeal: { en: 'Teal', am: 'ቲል' },
  palettePlum: { en: 'Plum', am: 'ሐምራዊ' },
  paletteRose: { en: 'Rose', am: 'ሮዝ' },
  paletteClay: { en: 'Clay', am: 'ሸክላ' },
  paletteGraphite: { en: 'Graphite', am: 'ግራፋይት' },
  schemeSystem: { en: 'Auto', am: 'ራስ-ሰር' },
  schemeLight: { en: 'Light', am: 'ብርሃን' },
  schemeDark: { en: 'Dark', am: 'ጨለማ' },
  switchToDark: { en: 'Switch to dark mode', am: 'ወደ ጨለማ ሁነታ ቀይር' },
  switchToLight: { en: 'Switch to light mode', am: 'ወደ ብርሃን ሁነታ ቀይር' },
  nameRow: { en: 'Name', am: 'ስም' },
  dailyReminder: { en: 'Daily reminder', am: 'የዕለት ማስታወሻ' },
  reminderOff: { en: 'Off', am: 'ጠፍቷል' },
  everyDayAt: { en: 'Every day at', am: 'በየቀኑ' },
  /*
   * Two language rows, not the design's one. `reader_language` is a separate column
   * and the Bible reader picks its translation from it, so collapsing the two would
   * quietly lock scripture to whatever the interface is set to.
   */
  uiLanguage: { en: 'App language', am: 'የመተግበሪያ ቋንቋ' },
  readerLanguage: { en: 'Scripture language', am: 'የቅዱሳት መጻሕፍት ቋንቋ' },
  deleteMyData: { en: 'Delete my data', am: 'መረጃዬን አጥፋ' },
  deleteConfirmTitle: { en: 'Delete everything?', am: 'ሁሉንም ይጥፋ?' },
  deleteConfirmBody: {
    en: 'Your reflections, favourites and streak are removed for good. This cannot be undone.',
    am: 'ማስታወሻዎችዎ፣ የተመረጡትና ተከታታይዎ ለዘላለም ይወገዳሉ። ይህ ሊቀለበስ አይችልም።',
  },
  deleteConfirm: { en: 'Delete', am: 'አጥፋ' },
  cancel: { en: 'Cancel', am: 'ተወው' },
  appVersion: { en: 'Elfegn 1.0', am: 'እልፍኝ 1.0' },

  summaryKicker: { en: 'SERIES SUMMARY', am: 'የተከታታይ ማጠቃለያ' },
  summaryLede: {
    en: 'Answer in your own words — a sentence is enough.',
    am: 'በራስዎ ቃላት ይመልሱ — አንድ ዓረፍተ ነገር ይበቃል።',
  },
  answered: { en: 'answered', am: 'ተመልሰዋል' },
  answerPlaceholder: { en: 'Write here…', am: 'እዚህ ይጻፉ…' },
  finishSeries: { en: 'Finish series', am: 'ተከታታዩን አጠናቅቅ' },
  summaryReady: {
    en: '{count} questions · finish the series',
    am: '{count} ጥያቄዎች · ተከታታዩን አጠናቅቅ',
  },
  summaryLocked: {
    en: '{count} parts still to read',
    am: 'ገና {count} ክፍሎች ይቀራሉ',
  },

  seriesCompleteKicker: { en: 'SERIES COMPLETE', am: 'ተከታታይ ተጠናቅቋል' },
  wellDone: { en: 'Well done.', am: 'እንኳን ደስ አለዎት።' },
  wellDoneNamed: { en: 'Well done, {name}.', am: 'እንኳን ደስ አለዎት፣ {name}።' },
  statParts: { en: 'PARTS', am: 'ክፍሎች' },
  statReflections: { en: 'REFLECTIONS', am: 'ማስታወሻዎች' },
  statDays: { en: 'DAYS', am: 'ቀናት' },
  startNextSeries: { en: 'Start the next series', am: 'ቀጣዩን ተከታታይ ጀምር' },
  backToDevotions: { en: 'Back to devotions', am: 'ወደ ጥሞናዎች ተመለስ' },

  journalKicker: { en: 'MY JOURNAL', am: 'የእኔ ማስታወሻ' },
  reflectionsTitle: { en: 'Reflections', am: 'ማስታወሻዎች' },
  reflectionCount: { en: '{count} reflections', am: '{count} ማስታወሻዎች' },
  reflectionCountOne: { en: '1 reflection', am: '1 ማስታወሻ' },
  rangeAll: { en: 'All time', am: 'ሁሉም ጊዜ' },
  rangeMonth: { en: 'Last month', am: 'ያለፈው ወር' },
  range3: { en: 'Last 3 months', am: 'ያለፉት 3 ወራት' },
  range6: { en: 'Last 6 months', am: 'ያለፉት 6 ወራት' },
  rangeYear: { en: 'Last year', am: 'ያለፈው ዓመት' },
  allSeries: { en: 'All', am: 'ሁሉም' },
  rangeCustom: { en: 'Custom range', am: 'ብጁ ክልል' },
  toWord: { en: 'to', am: 'እስከ' },

  /*
   * v3 copy, taken verbatim from `STR`, `LIB` and `OB` in the design's logic class.
   * Kickers are stored already upper-cased in English because Ethiopic has no case and
   * `textTransform` would be a no-op on one script and a lie on the other.
   */
  beginStudy: { en: 'Begin study', am: 'ጥናት ጀምር' },
  myStreak: { en: 'MY STREAK', am: 'የእኔ ተከታታይ' },
  streakRecent: { en: 'Recent days', am: 'የቅርብ ቀናት' },
  streakLast3: { en: '3 days', am: '3 ቀናት' },
  streakLast7: { en: '7 days', am: '7 ቀናት' },
  streakLast30: { en: '30 days', am: '30 ቀናት' },
  dayStreak: { en: 'DAY STREAK', am: 'ተከታታይ ቀናት' },
  bestStreakLabel: { en: 'BEST STREAK', am: 'ምርጥ ተከታታይ' },
  devotionsLabel: { en: 'DEVOTIONS', am: 'ጥሞናዎች' },
  calendarProgress: { en: '{done} of {total} days', am: 'ከ{total} ቀናት {done}' },
  reflectLabel: { en: 'REFLECT', am: 'ማሰላሰያ' },
  writePlaceholder: { en: 'Write your reflection…', am: 'ማሰላሰልዎን ይጻፉ…' },
  saveReflectionBtn: { en: 'Save to Reflections', am: 'ወደ ማሰላሰሎች አስቀምጥ' },
  updateReflectionBtn: { en: 'Update reflection', am: 'ማሰላሰልን አዘምን' },
  savedNote: { en: 'Saved to Reflections ✓', am: 'ተቀምጧል ✓' },
  genericReflectQ: {
    en: 'What is God saying to you in this passage?',
    am: 'እግዚአብሔር በዚህ ንባብ ምን ይነግርዎታል?',
  },
  keyVerseTag: { en: 'KEY VERSE', am: 'ቁልፍ ጥቅስ' },
  readFullChapter: { en: 'Read the full chapter', am: 'ሙሉውን ምዕራፍ አንብብ' },
  bibleHeaderEn: { en: 'HOLY BIBLE · NIV', am: 'መጽሐፍ ቅዱስ · NIV' },
  bibleHeaderAm: { en: 'HOLY BIBLE · AMHARIC', am: 'መጽሐፍ ቅዱስ · አማርኛ' },
  focusWord: { en: 'FOCUS', am: 'ትኩረት' },
  minShort: { en: 'min', am: 'ደቂቃ' },
  focusQuote: {
    en: '"Be still, and know that I am God."',
    am: '"ጸጥ በሉ፥ እኔም አምላክ እንደ ሆንሁ እወቁ።"',
  },
  readingWord: { en: 'READING', am: 'ንባብ' },
  partWord: { en: 'PART {n}', am: 'ክፍል {n}' },
  minutesRead: { en: '{n} min', am: '{n} ደቂቃ' },

  libraryKicker: { en: 'MY LIBRARY', am: 'የእኔ ቤተ መጻሕፍት' },
  seriesKicker: { en: 'SERIES', am: 'ተከታታይ ጥናት' },
  librarySearchPlaceholder: {
    en: 'Search devotions, series, verses…',
    am: 'ጥሞና፣ መጽሐፍ ወይም ጥቅስ ፈልግ…',
  },
  devotionCount: { en: '{count} devotions', am: '{count} ጥሞናዎች' },
  resultCount: { en: '{count} results', am: '{count} ውጤቶች' },
  resultCountOne: { en: '1 result', am: '1 ውጤት' },
  badgeContinue: { en: 'CONTINUE', am: 'ቀጥል' },
  badgeComplete: { en: 'COMPLETE', am: 'ተጠናቅቋል' },
  badgeInProgress: { en: 'IN PROGRESS', am: 'በመከናወን ላይ' },
  pillToday: { en: 'TODAY', am: 'ዛሬ' },
  pillNotRead: { en: 'NOT READ', am: 'አልተነበበም' },
  pillReflection: { en: 'REFLECTION', am: 'ማሰላሰል' },
  pillRead: { en: 'READ {date}', am: '{date} ተነብቧል' },
  pillLocked: { en: 'UNLOCKS {date}', am: '{date} ይከፈታል' },
  partsWord: { en: 'parts', am: 'ክፍሎች' },
  partsProgress: { en: '{done} of {total} parts', am: 'ከ{total} ክፍሎች {done}' },
  noneMatch: {
    en: 'No devotions match those filters.',
    am: 'ስፖስ ምንም ጥሞና አልተገኘም።',
  },
  seriesSummaryTitle: { en: 'Series summary', am: 'የተከታታይ ማጠቃለያ' },

  restartOnboarding: { en: 'Restart onboarding', am: 'ማስተዋወቂያውን እንደገና ጀምር' },
  ribbonReady: { en: '{part} devotion is ready', am: 'የ{part} ጥሞና ተዘጋጅቷል' },
} as const

export type StringKey = keyof typeof strings

export function translate(
  key: StringKey,
  language: Language,
  vars?: Record<string, string | number>,
): string {
  let text: string = strings[key][language]
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value))
    }
  }
  return text
}

/**
 * Ethiopic needs roughly 8–10% more line height than Latin at the same size, so it
 * is set per-language rather than globally.
 */
export const lineHeightFor = (language: Language, fontSize: number): number =>
  Math.round(fontSize * (language === 'am' ? 1.62 : 1.5))

/**
 * The rotating copy, from `GREET`, `MOTIVES` and `CFG_TXT` in the design's logic class.
 *
 * Arrays rather than `strings` entries, because the design picks one at random. The app
 * seeds the pick on the ministry date instead, so what a member sees is stable for the
 * day rather than changing under them on every render.
 */
export const GREETINGS: Record<Language, Record<PartOfDay, readonly string[]>> = {
  en: {
    morning: ['GOOD MORNING', 'RISE & SHINE', 'A NEW MORNING'],
    afternoon: ['GOOD AFTERNOON', 'HELLO AGAIN', 'A GOOD AFTERNOON'],
    evening: ['GOOD EVENING', 'WELCOME BACK', 'A CALM EVENING'],
    night: ['GOOD NIGHT', 'REST WELL', 'A QUIET NIGHT'],
  },
  am: {
    morning: ['መልካም ጠዋት', 'መልካም አዲስ ቀን', 'እንኳን አነጋህ'],
    afternoon: ['መልካም ከሰዓት', 'እንደገና ሰላም', 'መልካም ቀን'],
    evening: ['መልካም ምሽት', 'እንኳን ደህና መጣህ', 'የተረጋጋ ምሽት'],
    night: ['መልካም ሌሊት', 'መልካም እረፍት', 'ጸጥ ያለ ሌሊት'],
  },
}

export const MOTIVATIONS: Record<Language, readonly string[]> = {
  en: [
    'Stay close to the Vine today.',
    'His mercies are new this morning.',
    'One quiet moment can change everything.',
    'Abide, and let the fruit come.',
    'Be still, and know that He is God.',
    'You were not made to strive alone.',
  ],
  am: [
    'ዛሬ ወደ ወይኑ ግንድ ቅርብ ሁን።',
    'ምሕረቱ በዚህ ጠዋት አዲስ ነው።',
    'አንድ ጸጥ ያለ ጊዜ ሁሉንም ሊለውጥ ይችላል።',
    'ኑር፥ ፍሬውም ይምጣ።',
    'ጸጥ በል፥ እርሱም አምላክ እንደ ሆነ እወቅ።',
    'ብቻህን ለመታገል አልተፈጠርክም።',
  ],
}

/**
 * Weekday names, from the design's `DAYS` table.
 *
 * Sunday first, matching `Date.getDay()`. Upper-cased in English for the same reason as
 * the kickers: the date line under the greeting is set in the label family.
 */
export const WEEKDAYS: Record<Language, readonly string[]> = {
  en: ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
  am: ['እሑድ', 'ሰኞ', 'ማክሰኞ', 'ረቡዕ', 'ሐሙስ', 'ዓርብ', 'ቅዳሜ'],
}

/** Part-of-day words for the hero and the ribbon, from `PARTS_TXT.short`. */
export const PART_SHORT: Record<Language, Record<PartOfDay, string>> = {
  en: { morning: 'MORNING', afternoon: 'AFTERNOON', evening: 'EVENING', night: 'NIGHT' },
  am: { morning: 'ጠዋት', afternoon: 'ከሰዓት', evening: 'ምሽት', night: 'ሌሊት' },
}

/** Where the member is with their streak, for the words. See `streakStage` in v3-logic. */
export type StreakStage = 'none' | 'building' | 'streak' | 'held' | 'out'

/**
 * The streak message and its sub-line, by stage, from `CFG_TXT`.
 *
 * The design hardcodes its sample numbers into the sentences ("23 days of abiding",
 * "You've missed 2 days"). These take them as variables, so the screen can say something
 * true about the member's own record rather than something true about the mock-up.
 *
 * Variables: {count} the streak, {run} straight days so far, {left} days to seven, {more} the same
 * in English words, {number} the held streak, {missed} days missed, {missedText} the same in
 * words, {remaining} and {total} restores.
 */
export const STREAK_COPY: Record<
  Language,
  Record<StreakStage | 'lapsed', { msg: string; sub: string }>
> = {
  en: {
    none: {
      msg: 'Read today to begin.',
      sub: 'Seven days in a row lights your streak.',
    },
    building: {
      msg: '{run} of 7 days. Keep going.',
      sub: 'Read {more} in a row to light your streak.',
    },
    streak: {
      msg: '{count} days of abiding. Keep the fire burning.',
      sub: 'Miss a day and a shield can cover it.',
    },
    held: {
      msg: 'Your {number}-day streak is on hold.',
      sub: 'You missed {missedText}. Your streak waits on hold for as long as your shields can cover every missed day.',
    },
    out: {
      msg: 'Start again today.',
      sub: '{missedText} without a devotion. Your best was {best} days — one devotion begins the next run.',
    },
    /* Out, for someone who never reached a streak: nothing was lost, so there is no best to quote. */
    lapsed: {
      msg: 'Start again today.',
      sub: '{missedText} without a devotion. One devotion begins the next run, and seven in a row light your streak.',
    },
  },
  am: {
    none: {
      msg: 'ለመጀመር ዛሬ አንብብ።',
      sub: 'ሰባት ቀን በተከታታይ ተከታታይህን ያበራል።',
    },
    building: {
      msg: '{run} ከ7 ቀናት። ቀጥል።',
      sub: 'ተከታታይህን ለማብራት {left} ተጨማሪ ቀናት በተከታታይ አንብብ።',
    },
    streak: {
      msg: '{count} ቀናት የመኖር ጉዞ። እሳቱ እንዲነድ ያድርጉ።',
      sub: 'አንድ ቀን ቢያመልጥህ ጋሻ ሊሸፍነው ይችላል።',
    },
    held: {
      msg: 'የ{number} ቀን ተከታታይህ ቆሟል።',
      sub: '{missed} ቀን አምልጠዋል። ጋሻዎችህ ያመለጡትን ሁሉ መሸፈን እስከቻሉ ድረስ ተከታታይህ ቆሞ ይጠብቃል።',
    },
    out: {
      msg: 'ዛሬ እንደገና ጀምር።',
      sub: '{missed} ቀን ያለ ጥሞና። ከፍተኛው ተከታታይህ {best} ቀን ነበር — አንድ ጥሞና ቀጣዩን ይጀምራል።',
    },
    lapsed: {
      msg: 'ዛሬ እንደገና ጀምር።',
      sub: '{missed} ቀን ያለ ጥሞና። አንድ ጥሞና ቀጣዩን ይጀምራል፤ ሰባት ቀን በተከታታይ ተከታታይህን ያበራል።',
    },
  },
}

/** `{name}` substitution for the tables above, which do not go through `translate`. */
export const fill = (text: string, vars: Record<string, string | number>): string => {
  let out = text
  for (const [name, value] of Object.entries(vars)) out = out.replaceAll(`{${name}}`, String(value))
  return out
}
