# 萌坦大战 · Tank Battle 3D (v2.1 Stylized Cartoon 3D + Grok Tactics)

A modern stylized cartoon 3D tank battle game built with **Three.js + Vite + TypeScript + Blender glTF/GLB assets**, designed for both mobile touch (Android APK via **Capacitor**) and desktop keyboard + mouse play.

## What's New in v2.1

- **Grok Tactical Wave Mutators & Optional Live Battle Radio (`src/game/GrokTactics.ts`)**: Authored with **Grok (Expert)** ([session](https://grok.com/c/221acaf7-e2c8-4df0-b606-69d74bc8c15d)) as a zero-dependency strict TypeScript module:
  - **Dynamic Wave Mutators**: Each stage/wave activates a tactical mutator badge in the Battle HUD (`🌿 草原伏击`, `🏜️ 沙尘暴`, `❄️ 寒霜突袭`, `🌋 铁壁堡垒`, `💀 Boss超载`, etc.) scaling enemy speed, enemy/boss fire rate, score multipliers, power-up drop bonuses, and Boss Phase 2 enrage thresholds.
  - **Offline-First Tactical Radio + Opt-In xAI Grok API**: Delivers punchy bilingual battle callouts on stage start, wave mutators, barrel chain explosions, combo streaks, Boss Phase 2, 1P toggle, and victory. Works 100% offline with built-in tactical lines by default, and includes a top-bar **`⚡ Grok API`** popover so players can optionally enter their own xAI API key (stored locally in `localStorage['tank3d_xai_api_key']`, zero hardcoded keys) for live `grok-3-mini` radio callouts with silent offline fallback.

## What's New in v2.0

- **Stylized Cartoon 3D Models (`public/assets/models/`)**: 23 custom Blender-built `.glb` assets with hand-painted stylized PBR textures, beveled toy-diorama silhouettes, cartoon Fresnel rim-lighting, and articulated tank rigs (independent `turret` aim, `barrel` recoil kickback, scrolling tread UVs, `muzzle` flash sockets).
  - **5 Tank Classes**: Hero Player Tank, Enemy Scout (agile twin-autocannon flanker), Enemy Heavy (armored rusher with telegraph), Enemy Sniper (laser-sight warning beam), and Boss Dreadnought (multi-phase spread barrage, mortar circles & minion summons).
  - **12 Environment & Interactive Props**: Brick walls, ricochet steel armor walls, corner bunkers, destructible wooden crates & sandbags (drop power-ups), chain-reaction explosive red barrels, cartoon pines/palms, rock clusters, Czech hedgehogs, rotating radar towers, and animated base flags.
  - **4 Seamless Biome Ground Textures (`public/assets/textures/`)**: Meadow, Desert Canyon, Frost Fortress, and Volcanic Iron Citadel.
- **First-Person Commander / Gunner Camera (`1P / 3P` Toggle)**: Switch smoothly between elevated 3rd-person tactical view and **1st-person turret gunner view** (`V` key or HUD `1P/3P` toggle button) complete with synced barrel elevation/recoil, optical reticle HUD, target-lock indicator, and reactive hit-markers.
- **5-Stage Campaign & Upgrades**: Play through **青草训练营 (Grassland)**, **赤沙峡谷 (Desert Canyon)**, **极寒要塞 (Frost Fortress)**, **钢铁堡垒 (Iron Citadel)**, and **决战核心 (Boss Showdown)** with 3-star scoring, kill-streak combos, 4 power-ups (Heal, Rapid Fire, Energy Shield, Turbo Speed), and between-stage tank upgrades (Armor, Fire Rate, Speed, Shell Power).
- **Cartoon Mobile UI & Twin-Stick Touch Controls**: Glossy tactile HUD, directional tactical minimap, live 3D arena title/stage-select showcase, responsive mobile landscape & portrait twin-stick controls (`env(safe-area-inset-*)`), and immersive edge-to-edge Android packaging.

## Controls

### Mobile / Android Touch
- **Left virtual joystick** — drive the tank.
- **Right aim stick / drag** — aim turret & auto-fire (plus dedicated chunky **FIRE** button).
- **JUMP button** — leap with jet-flame VFX & landing shockwave.
- **1P / 3P button** — switch between 3rd-person and 1st-person gunner camera.

### Desktop
- **WASD / Arrow keys** — move (camera-relative in 1P mode)
- **Mouse** — aim turret (and barrel pitch in 1P), **Left Click** — fire
- **Space** — jump shockwave
- **V** — toggle `1P / 3P` camera mode
- **Esc / P** — pause

## Development

```bash
npm install
npm run dev        # Vite dev server at http://localhost:5173
npm run typecheck  # tsc --noEmit (strict)
npm run build      # tsc --noEmit && vite build -> dist/
```

### QA URL Params
- `?stage=N` (or `?level=N`) — start at stage `0..4` (`0`=Meadow, `1`=Desert, `2`=Frost, `3`=Iron Citadel, `4`=Boss Showdown).
- `?boss=1` — jump straight to the boss wave.
- `?cam=1p` — start directly in First-Person (`1P`) gunner view.

## Android APK Packaging (Capacitor)

The production web build (`dist/`, including all offline `.glb` models and biome textures under `assets/`) is packaged into a native Android shell (`com.rocketeee.tankbattle3d`, immersive fullscreen `sensorLandscape`) via Capacitor 6. Requires **JDK 17** and **Android SDK (API 34)**.

```bash
npm run build
npm run cap:sync           # npx cap sync android

# Build a directly phone-installable signed debug APK:
cd android
./gradlew assembleDebug    # Windows PowerShell: .\gradlew.bat assembleDebug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

For signed Google Play release builds, configure `android/keystore.properties` (gitignored) and run `./gradlew assembleRelease` or `./gradlew bundleRelease`.

## Tech Stack
- [Three.js](https://threejs.org/) `0.160` — WebGL 3D rendering & `GLTFLoader`
- [Blender](https://www.blender.org/) Python pipeline — procedural stylized cartoon `.glb` generation (`scripts/blender/`)
- [Vite](https://vitejs.dev/) `5` + [TypeScript](https://www.typescriptlang.org/) `5` (strict)
- [Capacitor](https://capacitorjs.com/) `6` — native Android APK packaging

## Project Layout
```
public/assets/
  models/tanks/      # 11 cartoon GLBs (5 tanks, 4 pickups, 2 shells) + manifest.json
  models/env/        # 12 cartoon environment & interactive prop GLBs + env_manifest.json
  textures/          # 4 seamless biome ground PNGs (meadow, desert, snow, volcano)
scripts/blender/
  build_tanks.py     # Blender generator for tanks, pickups & shells (+ tanks/ helpers)
  build_env.py       # Blender generator for environment props & biome textures (+ env/ helpers)
src/
  main.ts            # bootstrap + loading screen
  styles.css         # stylized cartoon HUD / menus / 1P scope / mobile touch controls
  ui/icons.ts        # custom cartoon SVG icon set
  game/
    Game.ts          # game orchestrator, combat loop, interactive cover & stage progression
    GrokTactics.ts   # Grok-authored wave mutators & offline-first / optional xAI Grok API radio
    UIContract.ts    # typed state/callback contract between 3D engine and HUD
    AssetManager.ts  # GLTFLoader + texture preloader & cache
    AssetFactory.ts  # stylized cartoon fallback meshes
    Player.ts        # player tank rig, recoil, tread UVs, jump skill & 1P/3P camera
    Enemy.ts         # Scout, Heavy & Sniper tank AI + laser telegraphs
    Boss.ts          # Boss Dreadnought multi-phase attacks & minion summons
    levels.ts        # 5 handcrafted stages across 4 biomes + interactive props
    Pickups.ts       # 3D floating power-up items (Heal, Rapid, Shield, Speed)
    Bullet.ts        # shell pool, trails & steel-wall ricochets
    Particles.ts     # cartoon explosions, muzzle flashes, shockwaves & tread dust
    Audio.ts         # procedural WebAudio SFX
    HealthBar.ts     # camera-facing 3D billboard health bars & floating damage numbers
    HUD.ts           # cartoon DOM HUD, 1P gunner reticle, minimap & upgrade/result modals
    Input.ts         # twin-stick mobile touch + desktop keyboard/mouse input
    util.ts          # math helpers
android/             # Capacitor 6 Android project (JDK 17 / API 34, immersive landscape)
capacitor.config.ts  # Capacitor Android packaging config
```

## 中文简介

**萌坦大战 v2.1（Tank Battle 3D）** 是一款基于 **Three.js + Vite + TypeScript + Blender GLB 美术管线** 打造的现代风格化卡通 3D 坦克对战游戏，支持桌面端键鼠与移动端双摇杆触屏操作，并可通过 **Capacitor** 直接打包为离线可玩的 Android APK。

- **Grok 战术波次词缀与实时电台（v2.1 新增）**：集成与 Grok (Expert) 协作编写的 `src/game/GrokTactics.ts` 模块，每关每波自动启用战术词缀（影响敌军移速、射速、得分倍率、掉落率与 Boss 狂暴阈值），并提供离线战术语音播报；玩家亦可在标题栏 `⚡ Grok API` 面板中自选填入个人 xAI API Key（仅存于浏览器本地 `localStorage`，无硬编码密钥）启用 `grok-3-mini` 实时战地播报。

- **风格化卡通 3D 全面升级**：23 个 Blender 制作的高细节卡通 `.glb` 3D 模型（含炮塔独立瞄准、炮管后坐力、履带滚动动画与 4 套无缝地貌贴图），搭配柔和阴影与卡通边缘光渲染。
- **第一人称 / 第三人称自由切换（1P / 3P）**：点击右上角 `1P/3P` 按钮或按 `V` 键，随时切入坦克炮手第一人称瞄准镜视角体验沉浸式炮击对战。
- **五大主题关卡与丰富战术互动**：青草训练营、赤沙峡谷、极寒要塞、钢铁堡垒与决战核心 Boss 战；支持可破坏木箱/沙袋掉落 3D 道具、连锁爆炸油桶、钢铁掩体跳弹、连杀倍率与关间坦克强化升级。
