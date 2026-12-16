import {
  DEFAULT_LOCALE,
  type LocaleEntry,
  type StoryContentBundle,
} from './types';

export const DEFAULT_EN_MESSAGES = {
  'title.archiveTag': 'ORBITAL WORKS ARCHIVE // SECTOR 01–03',
  'title.gameTitle': 'IRON HULL',
  'title.rigSubtitle': 'RIG-09 "PENDULUM" — HEAVY SALVAGE BATHYSCAPHE',
  'title.oculusGate': 'SECTOR 03 // OCULUS GATE',
  'title.civicOrder': 'CIVIC ORDER 44 · CLEARANCE PENDING',
  'title.rigBadge': 'RIG-09',
  'title.menuNewGame': 'NEW GAME',
  'title.menuContinueGame': 'CONTINUE GAME',
  'title.menuTutorial': 'TUTORIAL',
  'title.menuOptions': 'OPTIONS',
  'title.menuHistory': 'HISTORY',
  'title.statusNewGame': 'LAUNCH FROM SECTOR 01 // FRESH LOG',
  'title.statusContinue': '[STAGE {stage}/{total} · SCORE {score}]',
  'title.statusNoActiveRun': '[NO ACTIVE RUN]',
  'title.statusTutorial': 'TRAINING YARD // HOOKS, WALK, BRAKE & CANNON',
  'title.statusOptions': 'SFX {sfx} · SHAKE {shake} · {lang}',
  'title.statusHistory': 'ARCHIVE DOSSIER // RIG-09 "PENDULUM"',
  'title.tutorialPromptTitle': 'FIRST LAUNCH // TRAINING YARD',
  'title.tutorialPromptBody':
    'Would you like to run the Training Yard tutorial before launching into Sector 01?',
  'title.tutorialPromptYes': 'RUN TUTORIAL',
  'title.tutorialPromptNo': 'SKIP TO SECTOR 01',
  'title.footerHint': 'UP/DOWN or CLICK Select  |  ENTER/SPACE Confirm  |  ESC Back',
  'title.optionsHeader': 'SYSTEM OPTIONS // RIG-09 BULKHEAD CONFIG',
  'title.optionsSubheader': 'PERSISTED LOCALLY FOR THIS TERMINAL',
  'title.optionAudio': 'AUDIO SFX',
  'title.optionScreenShake': 'SCREEN SHAKE',
  'title.optionLanguage': 'LANGUAGE',
  'title.optionTouchControls': 'TOUCH CONTROLS',
  'title.optionClearSave': 'CLEAR SAVED RUN',
  'title.optionBack': 'BACK [ESC]',
  'title.valueOn': 'ON',
  'title.valueOff': 'OFF',
  'title.valueAuto': 'AUTO',
  'title.valueCleared': 'CLEARED',
  'title.valueNone': 'NONE',
  'title.saveStageStatus': 'STAGE {stage}/{total}',
  'title.historyBack': 'BACK [ESC]',
  'title.historyLoading': 'LOADING ARCHIVE DOSSIER...',

  'stage.stage-1-drift-yard': 'Drift Yard',
  'stage.stage-2-debris-chokepoint': 'Debris Chokepoint',
  'stage.stage-3-slingshot-run': 'Slingshot Run',
  'stage.stage-tutorial': 'Training Yard',

  'hud.stageFormat': 'STAGE {current}/{total} · {name}',
  'hud.sectLabel': 'SECT',
  'hud.hullLabel': 'HULL',
  'hud.hullHp': 'HP {hp}',
  'hud.shldLabel': 'SHLD',
  'hud.shldKey': 'SHD [W]',
  'hud.score': 'SCORE {score}',
  'hud.leftHook': 'L [Q/LMB] {status}',
  'hud.rightHook': 'R [E/RMB] {status}',
  'hud.sfxOn': 'SFX ON [M]',
  'hud.sfxOff': 'SFX OFF [M]',
  'hud.brakeReady': 'BRAKE [S]: READY',
  'hud.brakeCooldown': 'BRAKE [S]: {seconds}s',
  'hud.walkMode': 'WALK [A/D]',
  'hud.bossHud': '{designation} "{callsign}" · HULL {pct}%',
  'hud.desktopHint':
    'MOUSE Aim | LMB/Q & RMB/E Hooks (Hold Reel) | SPACE Cannon (Hold Charge) | W Shield | S Brake | A/D Walk | P/ESC Pause | R Restart | T Title | 1-3 Stage | M Mute | `/F2 Dev',
  'hud.touchHint':
    'DRAG Playfield to Aim | L/R Hooks (Hold Reel) | FIRE Cannon (Hold Charge) | SHD Shield | Top Bar: Pause / Restart / Title / SFX',

  'hook.stowed': 'STOWED',
  'hook.flying': 'FLYING',
  'hook.retract': 'RETRACT',
  'hook.repair': 'REPAIR {seconds}s',
  'hook.reeling': 'REELING',
  'hook.taut': 'TAUT',
  'hook.anchored': 'ANCHORED',

  'cannon.overload': 'CANNON OVERLOAD!',
  'cannon.overloading': 'OVERLOADING...',
  'cannon.charged': 'CANNON CHARGED',
  'cannon.charging': 'CHARGING {pct}%',
  'cannon.reload': 'CANNON RELOAD',
  'cannon.ready': 'CANNON READY',

  'overlay.readyTitle': 'RIG-09 "PENDULUM"',
  'overlay.readyBody':
    'Stage {current}/{total} · {name}\nQ/LMB & E/RMB toggle hooks (hold to reel) · W Shield\nSPACE fires cannon (hold to charge · dual-hook overload)',
  'overlay.readyPrompt': 'Fire cannon or launch either hook to begin · [T] Title',
  'overlay.readyPromptTouch': 'Tap FIRE or launch either hook to begin',
  'overlay.pausedTitle': 'PAUSED',
  'overlay.pausedBody': 'Simulation paused',
  'overlay.pausedPrompt': 'Press P or ESC to Resume · R Restart · [T] Title',
  'overlay.pausedPromptTouch': 'Tap RESUME to continue · RESTART or TITLE above',
  'overlay.bossIntroPrompt': 'PRESS SPACE OR ENTER TO ENGAGE',
  'overlay.bossIntroPromptTouch': 'TAP ENGAGE TO BEGIN BATTLE',
  'overlay.deadHullTitle': 'HULL DESTROYED',
  'overlay.deadHullBody': 'Destroyed by hostile fire\nTime: {time} · Score: {score}',
  'overlay.deadSignalTitle': 'SIGNAL LOST',
  'overlay.deadSignalBody': '{reason}\nTime: {time} · Score: {score}',
  'overlay.boundaryLeft': 'Consumed by the left hazard wall',
  'overlay.boundaryRight': 'Drifted past the far-right sector boundary',
  'overlay.boundaryTop': 'Lost above the upper drift boundary',
  'overlay.boundaryBottom': 'Lost below the lower drift boundary',
  'overlay.retryBossPrompt': 'Press R or SPACE to Retry Boss · [T] Title',
  'overlay.retryPrompt': 'Press R or SPACE to Retry · [T] Title',
  'overlay.retryBossPromptTouch': 'Tap RETRY to face the boss again',
  'overlay.retryPromptTouch': 'Tap RETRY to run the stage again',
  'overlay.clearedTitle': 'STAGE CLEARED',
  'overlay.clearedSummary': '{name} complete in {time} · Time Bonus +{timeBonus}',
  'overlay.clearedAsteroids':
    'Asteroids Destroyed: {asteroids} (+{asteroidPoints}) · Enemies: {enemies} (+{enemyPoints})',
  'overlay.clearedOverloadKills': 'Overload Kills: {kills} (+{bonus})',
  'overlay.clearedFinalScore': 'FINAL SCORE: {score}',
  'overlay.clearedNextPrompt': 'Press SPACE or ENTER for Next Stage · [T] Title',
  'overlay.clearedLoopPrompt': 'Press SPACE or ENTER to Loop to Stage 1 · [T] Title',
  'overlay.clearedNextPromptTouch': 'Tap NEXT STAGE to continue',
  'overlay.clearedLoopPromptTouch': 'Tap STAGE 1 to loop the campaign',

  'dev.toggle': 'DEV',
  'dev.title': 'DEV PARAMETERS',
  'dev.language': 'Language',
  'dev.asteroidDensity': 'Asteroid Density',
  'dev.enemyCount': 'Enemy Count',
  'dev.hookChainLength': 'Hook Chain Length',
  'dev.hookHoldSpeed': 'Hook Hold Speed',
  'dev.hookRepairTime': 'Hook Repair Time',
  'dev.projectileSpeed': 'Projectile Speed',
  'dev.scrollSpeedScale': 'Scroll Speed Scale',
  'dev.chainDisable': 'Chain Stun Duration',
  'dev.overloadExplosionRatio': 'Overload Blast Radius',
  'dev.resetDefaults': 'Reset Defaults',

  'tutorial.bannerFormat': 'TUTORIAL {step}/{total} · {instruction}',
  'tutorial.step1': 'Anchor a hook onto an asteroid with LMB/Q or RMB/E',
  'tutorial.step2': 'Reel close to an asteroid and walk its surface with A / D',
  'tutorial.step3': 'Press S to fire the Space Brake and halt your drift',
  'tutorial.step4': 'Press SPACE to fire the cannon (hold to charge)',
  'tutorial.step5': 'Swing and thrust through the exit Oculus on the right',
  'tutorial.completeBanner': 'TRAINING OBJECTIVES COMPLETE · PROCEED TO EXIT OCULUS',
  'tutorial.clearedTitle': 'TRAINING COMPLETE',
  'tutorial.clearedBody':
    'RIG-09 systems certified in {time}.\nHooks, surface walk, space brake, and cannon online.',
  'tutorial.clearedPrompt': 'Press SPACE or ENTER for Sector 01 · [T] Title',
  'tutorial.clearedPromptTouch': 'Tap NEXT STAGE to launch Sector 01',

  'touch.leftHook': 'L HOOK',
  'touch.rightHook': 'R HOOK',
  'touch.shield': 'SHIELD',
  'touch.cannon': 'FIRE',
  'touch.pause': 'PAUSE',
  'touch.resume': 'RESUME',
  'touch.restart': 'RESTART',
  'touch.title': 'TITLE',
  'touch.sfxOn': 'SFX ON',
  'touch.sfxOff': 'SFX OFF',
  'touch.engage': 'ENGAGE',
  'touch.retry': 'RETRY',
  'touch.nextStage': 'NEXT STAGE',
  'touch.loopStage': 'STAGE 1',
} as const;

export type TranslationKey = keyof typeof DEFAULT_EN_MESSAGES;

export const DEFAULT_LOCALES: readonly LocaleEntry[] = [
  { code: 'en', label: 'ENGLISH' },
  { code: 'es', label: 'ESPAÑOL' },
  { code: 'es-ve', label: 'ESPAÑOL (VE)' },
  { code: 'pt-br', label: 'PORTUGUÊS (BR)' },
];

export const DEFAULT_EN_STORY_CONTENT: StoryContentBundle = {
  locale: DEFAULT_LOCALE,
  history: {
    title: 'CIVIC ARCHIVE DOSSIER // RIG-09 "PENDULUM"',
    subtitle: 'CLASS: HEAVY SALVAGE BATHYSCAPHE  ·  STATUS: ACTIVE IN SECTOR LANES',
    sections: [
      {
        heading: '01 // COMMISSIONING',
        body:
          'Built in the Orbital Works Era as a deep-void concrete-ring maintenance bathyscaphe. ' +
          'Bulbous riveted shell, twin salvage winches, and a stubby heavy-bore demolition cannon ' +
          'for clearing masonry drift from the Colosseum-arched orbital silos.',
      },
      {
        heading: '02 // THE SILENCE',
        body:
          'Decades after the original builders vanished, the automated sectors decayed into drifting ' +
          'concrete rubble, rogue mining crawlers, and derelict patrol tugs. RIG-09 outlived its ' +
          'foundry through weld-patched heat plates and salvaged brass fittings.',
      },
      {
        heading: '03 // THE PASSAGE',
        body:
          'Now running the outer megastructure lanes toward the Sector 03 Oculus, Pendulum faces ' +
          'older rebel rigs that never stood down — foremost among them RIG-04 "BALLAST", sealed ' +
          'behind Civic Order 44.',
      },
    ],
  },
  bossRig04: {
    title: 'WARDEN OF THE OUTER OCULUS',
    lines: [
      'INCOMING HAIL // RIG-04 "BALLAST" // SECTOR 03 BULKHEAD WARDEN',
      'Commissioned twelve years before RIG-09 Pendulum to seal the outer concrete rings.',
      'When the builders vanished, Ballast welded its locks shut under Civic Order 44: NO VESSEL PASSES THE OCULUS.',
      'Arena bulkhead expanding. Use the radar minimap to track Ballast, anchor on the masonry ribs, and break its hull.',
    ],
  },
  epilogue: {
    title: 'OUTER OCULUS BREACHED',
    lines: [
      'RIG-04 "BALLAST" has fallen. The Sector 03 bulkhead unseals.',
      'Passive radar pings another rig in the proximities of the Foundry Ring...',
      'TRANSPONDER MATCH: RIG-12 "OCULUS" · TO BE CONTINUED...',
    ],
  },
};
