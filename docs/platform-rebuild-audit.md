# GutPlay Platform Rebuild — Reference Audit

Date: 2026-12-18
Status: Discovery baseline; no production behavior changed by this document.

## Reference separation

### Reference A — Livecade platform / creator workspace (uploaded video 1000266932.mp4)
The 21.9-second recording was reviewed sequentially across the full timeline, not treated as a single screenshot. It shows:
- Public product site with a primary start action, how-it-works content, game discovery, category browsing, and navigation entries for Games, Features, Pricing, Gifts, Docs, and About.
- A game workspace for PFP Printer with a game canvas/preview and account/plan context.
- A plan/upgrade surface with plan price and feature limits.
- A persistent mobile workspace navigation with Controls, Game, and Pad areas.
- A Controls view with a LIVE simulator, start/pause/restart/end session actions, send-message action, stream settings, toggles for comment reader and alerts, and event/action trigger configuration.
- Trigger configuration visibly includes event sources such as follow, comment, gifts, and selectable actions/values. Additional lower settings include game options and effects.
GutPlay must implement equivalent *capabilities and workflow categories*, not copy Livecade branding, assets, text, or exact visual identity.

### Reference B — TikTok LIVE horse-racing game (uploaded video 1000266940.mp4)
The 18.8-second recording was reviewed sequentially across the full timeline. It shows:
- A full-screen vertical LIVE overlay with many parallel racing lanes.
- Country labels/flags and individual animated horse runners.
- A compact race scoreboard/header.
- TikTok LIVE chat and gift controls remain visible around the game overlay.
- Gift-driven support appears as highlighted supporter activity and multipliers/boost indicators on the race lanes.
This is a game to add to GutPlay's game catalog after the platform foundation. It is not the reference for the main platform dashboard.

## Current repository baseline (main)

- The deployed app is a Node.js server with a static-site router, a game catalog built from `games/<id>/game.json`, account/billing routes, an admin page, and WebSocket live-event delivery.
- `/api/games` returns the game catalog; the current main branch does not contain `games/tikplay-racing/`.
- `/api/state` and `/api/rules` are admin-only. Existing live connection and event processing live in `server.js`.
- Existing events include gift, chat, like, viewers, follow, share, and stream-end. The rules engine currently supports announce, points, and effect actions.
- The existing admin page supports connecting a TikTok username, showing live events, leaderboard reset, customer administration, and global interaction rules. It is not yet a full per-game control workspace.
- Printer Studio is a standalone page with its own local controls and rendering logic; it is not yet integrated into a unified per-game settings model.
- The current Control Center is a shortcut/status page. It reads `/api/games` and admin-only `/api/state`; it does not yet provide the workspace shown in Reference A.
- The current Control Center content only has Arabic/English translations even though the broader site and printer have 25 locale dictionaries.
- A current shortcut pointed to `/games/tikplay-racing/`, but that route is absent from main. This branch changes that shortcut to the existing game library until the racing feature is reviewed and integrated.

## Required implementation phases

1. **Platform shell and navigation**
   - Build a responsive, mobile-first workspace with persistent navigation for Controls, Game/Preview, and Pad/Tools.
   - Add distinct product areas: Overview, Game Library, selected Game Workspace, Live Controls, Event Triggers, Stream Settings, Effects, Account/Plan, Documentation/Help.
   - Preserve GutPlay's own visual language and assets.

2. **Game workspace contract**
   - Define a versioned game manifest and settings schema.
   - Each game declares supported events, configurable settings, preview route, overlay route, and capabilities.
   - Render only controls backed by a real schema/action; never show inert buttons.

3. **Live session and event layer**
   - Separate simulator events from real TikTok LIVE events in UI and API.
   - Add safe start/pause/resume/restart/end lifecycle semantics with explicit server confirmation.
   - Provide event source configuration for comments, gifts, follows, likes, shares, and joins only where the connector actually supplies the event.
   - Add per-room/per-game rules with validation, persistence, authorization, and audit-safe error handling.

4. **Preview and simulator**
   - Provide a preview canvas for the selected game.
   - Simulator can generate clearly marked local test events and must never be labelled as a real TikTok connection.
   - Test mobile viewport, full-screen overlay, orientation, safe areas, and long names/RTL text.

5. **Game: Horse Racing**
   - Integrate as a separate catalog game only after the platform contract exists.
   - Rebuild the racing presentation to fit the vertical LIVE overlay in Reference B.
   - Connect actual incoming supported gift events to the relevant lane/participant logic; keep simulation clearly separate.
   - Define race lifecycle, lane assignment, supporter identity, gift multipliers, anti-spam/duplicate handling, round reset, and winner state.

6. **Quality gates**
   - Keep all existing routes and APIs backward-compatible unless a migration is explicitly tested.
   - Run syntax checks, i18n checks, server smoke tests, API authorization tests, WebSocket event tests, and game-manifest validation.
   - Add browser-level responsive checks at phone and desktop sizes before release.
   - Do not claim a visual/device test that was not actually performed.
   - Deploy only a reviewed, green build; verify the exact deployed commit and HTTP routes after deploy.

## Acceptance rule

A control is considered implemented only when it has a defined state, validated input, an authorized action/API, success and error feedback, and a test. Any capability that depends on a real TikTok LIVE event must be labelled unavailable until an actual event path has been implemented and verified.
