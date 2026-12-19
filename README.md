# VICE LEONIDA // Open-World 3D Web Game

An open-world 3D Vice-inspired web game built with **Three.js**, **TypeScript**, and **Vite** — featuring **Desktop (Keyboard + Mouse)** and **Full Mobile Multi-Touch** support across both landscape and portrait phones.

## Features
- **360° Leonida Island**: Urban city grid, Ocean Drive, sandy beaches, surrounding ocean with swimming/drowning mechanics, stunt ramps, and Vice Customs Pay 'n' Spray garage.
- **3rd-Person & 1st-Person Cockpit POV**: Seamless toggle (`V` or POV chip) with seated driver animations, rotating steering wheels, and 1st-person weapon viewmodels.
- **Switchable Protagonists**: Play as **Lucia** or **Jason** (`Tab` or HUD chip).
- **Living City AI**: Autonomous bot traffic following traffic lights, sidewalk pedestrians, and hijackable civilian & emergency vehicles (`F`/`E` or tap **HIJACK**).
- **VCPD Wanted System & Combat**: 5-star police pursuits, live evasion cooldown tracker, 4 weapons (Fists, 9mm Pistol, SMG, Tactical Carbine), ADS aiming, and Vice Customs repaint/repair.
- **Procedural WebAudio Engine**: Synthesized engine RPM, tire drift screech, sirens, horns, gunshots, and 3 procedural car radio stations (**Flash FM Synthwave**, **Caliente Latin**, **Bassline 808**).
- **iFruit Leonida Smartphone & Contracts**: Launch Ocean Drive Supercar Boost, Neon Boulevard Time Trial, or VIP Repo Hijack directly from the iFruit phone (`M` or HUD button).
- **Full Phone & Tablet Compatibility**:
  - Multi-touch floating analog joystick with outer auto-sprint ring
  - Slide-capable steering pad (`◀` / `▶`) or optional analog stick steering
  - Independent swipe-to-look camera surface & drag-while-firing aiming
  - Ergonomic Gas, Brake/Rev, Drift, Nitro, Horn/Siren, Rear Cam, and Exit Car controls
  - Safe-area (`viewport-fit=cover`) + `100dvh` responsive HUD for Portrait & Landscape phones

## Quick Start

```bash
npm install
npm run dev
```

To test on your phone over local Wi-Fi:
```bash
npm run dev -- --host
```

To build for production:
```bash
npm run build
npm run preview
```

## Controls

| Action | Desktop | Phone / Tablet |
| --- | --- | --- |
| Move / Drive | `W A S D` / Arrow Keys | Left Virtual Joystick / `◀ ▶` Steer & `GAS / BRAKE` |
| Look Around | Mouse | Swipe screen / Drag on `FIRE` button |
| 3rd / 1st-Person POV | `V` | Tap `3RD / 1ST POV` HUD chip |
| Enter / Hijack Vehicle | `F` or `E` | Tap pulsing `ENTER` / `HIJACK` button |
| Sprint / Nitro Boost | `Left Shift` | Outer joystick ring / `RUN` / `NOS` |
| Jump / Handbrake Drift | `Space` | `JUMP` / `DRIFT` |
| Aim / Shoot | Right / Left Click | `ADS` toggle / `FIRE` |
| Switch Weapons | `1–4` or Mouse Wheel | Tap weapon slots in HUD |
| iFruit Contracts | `M` | Tap `iFRUIT` HUD chip |
| Switch Radio / Horn | `R` / `H` | Tap Radio pill / `HORN` |
| Radar Map Zoom | Click Minimap | Tap Minimap (`1X` ↔ `MAP`) |
| Pause & Settings | `Esc` | Tap Menu icon |

## Open-Source 3D Assets & Credits
- **Poly Haven**: Scanned PBR asphalt/concrete textures & Venice Sunset HDR
- **Three.js Examples (MIT/CC-BY)**: Ferrari 458, LittlestTokyo, Flamingo, Soldier, Xbot, RobotExpressive
- **Khronos glTF-Sample-Assets (CC-BY/CC0)**: CarConcept, CesiumMilkTruck
- **Objaverse & SimReady/CC0**: City vehicles, buildings, roads, and island flora
