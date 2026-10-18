-- Abide — the streak is described the same way on every surface.
--
-- Two default notification wordings contradicted the streak rules:
--
-- * `streak_at_risk` said "Your streak ends at midnight" to a member with only three or four
--   straight days. Until the seventh day there is no streak to end, and a streak with shields
--   left goes on hold rather than ending. The new words are true at every stage.
-- * `repair_available` said "You can repair your streak", the one place the mechanic was called
--   repair: members know them as shields, and a streak that is waiting is "on hold".
--
-- Copy is content, and a ministry may have edited it. Only a row that still holds the exact
-- wording this migration replaces is changed; an edited row is left alone. New ministries are
-- seeded with the new wording through a wrapper around the original seed function.

update notification_templates
   set title_en = 'Today is still open',
       title_am = 'ዛሬ አሁንም ክፍት ነው',
       body_en  = 'A few minutes keeps your {streak}-day run going.',
       body_am  = 'ጥቂት ደቂቃዎች የ{streak} ቀን ጉዞህን ያስቀጥላል።',
       variants = '[{"title_en":"Still time today","title_am":"ዛሬ አሁንም ጊዜ አለ",
                    "body_en":"Read before midnight and your {streak}-day run keeps going.",
                    "body_am":"ከእኩለ ሌሊት በፊት ካነበብክ የ{streak} ቀን ጉዞህ ይቀጥላል።"}]'::jsonb
 where kind = 'streak_at_risk'
   and title_en = 'Your streak ends at midnight'
   and body_en = 'Today is still open. A few minutes keeps it alive.';

update notification_templates
   set title_en = 'Your streak is on hold',
       title_am = 'ተከታታይህ ቆሟል',
       body_en  = 'Your shields can still save it.',
       body_am  = 'ጋሻዎችህ አሁንም ሊያድኑት ይችላሉ።'
 where kind = 'repair_available'
   and title_en = 'You can repair your streak'
   and body_en = 'A day you missed can still be put right.';

-- New ministries: seed as before, then bring the two rows to the new wording.
alter function seed_notification_templates(uuid) rename to seed_notification_templates_v1;

create or replace function seed_notification_templates(p_ministry uuid)
  returns int
  language plpgsql security definer set search_path = public as $fn$
declare
  v_seeded int;
begin
  v_seeded := seed_notification_templates_v1(p_ministry);

  update notification_templates
     set title_en = 'Today is still open',
         title_am = 'ዛሬ አሁንም ክፍት ነው',
         body_en  = 'A few minutes keeps your {streak}-day run going.',
         body_am  = 'ጥቂት ደቂቃዎች የ{streak} ቀን ጉዞህን ያስቀጥላል።',
         variants = '[{"title_en":"Still time today","title_am":"ዛሬ አሁንም ጊዜ አለ",
                      "body_en":"Read before midnight and your {streak}-day run keeps going.",
                      "body_am":"ከእኩለ ሌሊት በፊት ካነበብክ የ{streak} ቀን ጉዞህ ይቀጥላል።"}]'::jsonb
   where ministry_id = p_ministry
     and kind = 'streak_at_risk'
     and title_en = 'Your streak ends at midnight';

  update notification_templates
     set title_en = 'Your streak is on hold',
         title_am = 'ተከታታይህ ቆሟል',
         body_en  = 'Your shields can still save it.',
         body_am  = 'ጋሻዎችህ አሁንም ሊያድኑት ይችላሉ።'
   where ministry_id = p_ministry
     and kind = 'repair_available'
     and title_en = 'You can repair your streak';

  return v_seeded;
end;
$fn$;
