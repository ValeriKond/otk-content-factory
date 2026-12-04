/**
 * Справочник набора «Комикс ОТК» для Opus (стиль с kit = "comic").
 * Набор перенесён из студии роликов-комиксов: см. src/kits/comic.
 */
export const COMIC_KIT_DOC = `
## THIS STYLE USES THE «КОМИКС ОТК» KIT — BUILD THE SCENE FROM IT (MANDATORY)
The kit is a finished pixel-art comic library (hand-made sprites, rigged presenter with gestures, comic panels, sound effects).
Do NOT draw the style from scratch. Assemble the scene from \`Kit.*\` (already in scope, no imports). Canvas is 1080×1920 (9:16).
Kit has its OWN palette (paper #F3EBD8, ink #141014, yellow #FFE14D, red #E8322B, accents per scene) — this overrides the BRAND palette and the background rule.

Timing is automatic: the kit reads the word timings of THIS scene's voiceover (lip-sync, captions, word-triggered events).
\`hit\` = the beginning of the KEY WORD of the voiceover text (e.g. "миллион"); on it: highlight in the caption, brows up, boom, sounds.
\`at("слово")\` → frame where that word starts (use it to trigger events in custom pages).

### Level 1 — ready scene templates (preferred; 3–15 lines of code)
- \`<Kit.HostScene hit pose accent boom? cta? first? who? look? brows? pose2? pose2At? wink? />\` — presenter full height on a bright
  backdrop with rotating rays, text in a speech bubble. cta={true | "ТЕКСТ КНОПКИ"} → final card with the OTK logo and button. wink → sunglasses fly off at the end (final scene).
- \`<Kit.PageScene page hit accent boom? />\` — comic page with a pixel world; bottom: yellow narrator plate + presenter window.
- \`<Kit.ComicScene page hit accent boom? boomX? boomY? />\` — full story page, narrator plate on top, presenter acts inside panels.
- \`<Kit.CustomPage hit accent boom? pose? narration?="top"|"none">{({ f, at, hitF }) => <>…your panels…</>}</Kit.CustomPage>\` —
  paper background + yellow narrator plate on top (y 36..286) — YOU draw the panels below (y ≥ 320) from parts (level 2).
Common props: who="hero" (drawn presenter in a bomber jacket, default) | "mikhail" (CEO from a photo);
pose: idle | stop | point | shrug | three | thumbs | cross | magnifier | phone | wave; pose2 + pose2At="слово" — gesture change on a word;
look: plain | detective | guard | visor | crown | shades; brows: angry | up; accent — page/backdrop color
(#E8322B red, #2BC46B green, #2B3A7A navy, #FFB020 orange, #6C3FC4 violet); boom: short shout "БАМ!", "500 ₽!" (≤ 8 chars);
first={true} ONLY for scene 1 (no page-turn); noSfx to mute auto sounds.

READY PAGES have FIXED story content — use one only if its content truly matches the scene, otherwise use CustomPage:
- PageScene page: night (warehouse at night 17:40, lightning, truck at lit gates) · office (logist Lena happy, carrier card from an exchange fills in)
  · gate (truck approaches checkpoint, smirking driver, phone check «Зарегистрирован 3 ДНЯ НАЗАД») · evidence (VTS: truck of another owner, wall of 14 complaints)
  · leave (barrier closed, truck drives away in rain, angry driver).
- ComicScene page: hook (hero shocked, alarm, dismissal order stamped) · chat (fake carrier writes in messenger) · deal (contract fills in and gets stamped)
  · check (OTK check: real vs fake card, other INN, zero trips) · call (hero calls the real carrier, confused) · villain (fraudster copies a logo, row of fake companies)
  · calm (evening, tea, «Проверено ОТК», timer 3 min) · cta (otk.su plate, hero in shades)
  · noir: nhook · nfile · nnumber · ncall1 · ncall2 · nmask · nverdict · ncta (driver phone substitution case, dark)
  · insurance UI (lk.otk.su): shook · spaper · sform · soffers · sprice · strust · scta · khello · kstep1 · kstep2 · kprices · kstep3 · krule1 · krule2 · krule3 · klater · kcta.

### Level 2 — parts for CustomPage (positions in px of the 1080×1920 canvas)
- \`<Kit.Frame x y w h tilt? bg?>\` — comic panel: thick ink border, hard shadow, clips content. Main building block.
- \`<Kit.Panel x y w h tilt? bg?>\` — panel with white margin. \`<Kit.Cam f from={[x,y,scale]} to={[x,y,scale]} dur>\` — slow camera move inside a panel.
- \`<Kit.Sprite src x y s?>\` — pixel sprite (s = pixel scale, default 5; size = sprite size × s):
  backgrounds bg_night 256×224, bg_gate 256×224, bg_office 256×200, bg_room 256×224, bg_street 256×224, bg_board 256×224, office_desk 256×64, map_land 200×110, cab_window 200×160;
  people (72–84 px wide): lena_smile/lena_blink/lena_shock (logist Lena), driver_smirk/driver_blink/driver_angry, boss_calm/boss_shock,
  villain_smirk/villain_shock (fraudster), stranger_hide/stranger_talk (faceless stranger); trucks truck_side, truck_side_blue (156×70), truck_front 104×100, truck_back 96×96; barrier_arm 126×10.
  For a background filling a 1008-wide panel use s≈4–5 and style={{ transformOrigin: "0 0" }}.
- \`<Kit.Presenter scale pose? look? brows? flip? quiet? noBody?>\` — the talking presenter (scale 1 ≈ 460×460 px body; 1.4–2.2 in panels). Wrap in an absolutely positioned div.
- \`<Kit.Rain f w h n? seed?>\`, \`<Kit.Glow x y r color>\`, \`<Kit.PixText x y size color>\` (pixel font label), \`<Kit.Chapter label f>\` (yellow tilted label),
  \`<Kit.Boom label f at color x y size?>\`, \`<Kit.Poof f cx cy>\`, \`<Kit.Halftone color>\` (dotted fill), \`<Kit.CtaCard f accent pressAt label?>\`.
- \`<Kit.Sfx name at volume?>\` — sound at frame \`at\` (volume ≤ 0.45, usually 0.15–0.35). Names: beam, blip, buzz, charge, choir, coin, dial, dmg, drone_hit, gameover, glitch, heartbeat, levelup, pageturn, paper, poof, record, rewind, ring, ringback, scan, shatter, shock, stamp, static, ticks, type, vibrate, victory, whoosh. ONLY these names — there is NO \`pop\` sound (\`Kit.pop\` is an animation helper).
- Helpers: \`Kit.pop(f, start, len?)\` (0→1 with overshoot), \`Kit.ease(f, a, b)\`, \`Kit.INK\`, \`Kit.PAPER\`, \`Kit.fonts.display\` (Unbounded 900, headlines),
  \`Kit.fonts.text\` (Rubik 700/900), \`Kit.fonts.pixel\` (Press Start 2P — keep ≤ 28 px).

### Rules
- Narration/bubble text comes from the voiceover automatically — do NOT duplicate the voiceover as big text; panels show the WORLD and evidence (cards, numbers, stamps).
- Every text you draw must fit its panel: pixel font ≤ 28 px and short; long lines → Kit.fonts.text with wrapping.
- Keep panels inside the canvas (x ≥ 36, x+w ≤ 1044, y+h ≤ 1884). Leave the narrator zone (top 36..286) free in CustomPage/ComicScene.
- One event per word: trigger panel entrances / stamps / sounds with at("слово").

### Example (custom page)
export const Scene = () => (
  <Kit.CustomPage hit="три" accent="#E8322B" pose="point">
    {({ f, at, hitF }) => (
      <>
        <Kit.Frame x={36} y={330} w={1008} h={760}>
          <Kit.Cam f={f} from={[0, 0, 1]} to={[0, 0, 1.06]} dur={120}>
            <Kit.Sprite src="bg_gate" x={-136} y={-180} s={5} style={{ transformOrigin: "0 0" }} />
            <Kit.Sprite src="truck_front" x={360} y={260} s={4} />
          </Kit.Cam>
          <Kit.PixText x={30} y={28} size={26} color="#FFD84A">КПП · 17:52</Kit.PixText>
        </Kit.Frame>
        <Kit.Frame x={36} y={1130} w={560} h={730} bg="#B8261E">
          <Kit.Sprite src={f >= hitF ? "driver_angry" : "driver_smirk"} x={70} y={260} s={4.5} />
        </Kit.Frame>
        <div style={{ position: "absolute", left: 600, top: 1300 }}><Kit.Presenter scale={0.95} pose="phone" /></div>
        <Kit.Sfx name="blip" at={at("проверка")} volume={0.2} />
      </>
    )}
  </Kit.CustomPage>
);
`.trim();
