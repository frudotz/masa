import type { tr } from './tr';

export const en: Record<keyof typeof tr, string> = {
  // Brand & navigation
  appName: 'Masa',
  appTagline: 'Browser board and card games with friends',
  skipToContent: 'Skip to content',
  navPrimaryLabel: 'Primary navigation',
  navCatalogue: 'Catalogue',
  navLobby: 'Room',
  navTable: 'Table',
  navSettings: 'Settings',
  navAbout: 'About / Legal',
  footerNavLabel: 'Footer links',
  footerSummary: 'Free, ad-free, no-account browser game table.',
  quickThemeToLight: 'Switch to light theme',
  quickThemeToDark: 'Switch to dark theme',
  quickLocaleSwitch: 'TR',
  quickLocaleLabel: 'TR — Switch language to Turkish',

  // Demo banner
  demoBannerTitle: 'Local preview adapter active',
  demoBannerBody:
    'This shell is currently driven by a local fake connection adapter. No live server, WebRTC transport, or online room is active here.',
  demoBadge: 'Preview data',

  // Common actions
  actionCreateRoom: 'Create room',
  actionJoinRoom: 'Join room',
  actionPlayLocal: 'Play local',
  actionPlayBots: 'Play with bots',
  actionBackToCatalogue: 'Back to catalogue',
  actionBackToLobby: 'Back to room',
  actionClose: 'Close',
  actionCancel: 'Cancel',
  actionConfirm: 'Confirm',
  actionCopy: 'Copy',
  actionCopied: 'Copied',
  actionRetry: 'Try again',
  actionLeave: 'Leave',
  actionContinue: 'Continue',
  actionDismiss: 'Dismiss notice',

  // Catalogue
  catalogueTitle: 'Game catalogue',
  catalogueSubtitle:
    'Pick a game to start locally right away, or open a private room for friends.',
  catalogueSearchLabel: 'Search games',
  catalogueSearchPlaceholder: 'Search by title or type',
  cataloguePlayersFilterLabel: 'Player count',
  cataloguePlayersAll: 'All',
  cataloguePlayers2: '2 players',
  cataloguePlayers3to4: '3–4 players',
  cataloguePlayers5plus: '5+ players',
  catalogueModeFilterLabel: 'Play mode',
  catalogueModeAll: 'All modes',
  catalogueModeOnline: 'Online room',
  catalogueModeLocal: 'Local / Bots',
  catalogueEmptyTitle: 'No matching games found',
  catalogueEmptyBody: 'Clear your search query or filters and try again.',
  catalogueClearFilters: 'Clear filters',
  catalogueQuickJoinTitle: 'Join a room by short code',
  catalogueQuickJoinHint:
    'Enter an 8-character room code to knock and join once the host approves.',
  catalogueQuickJoinCodeLabel: 'Room code',
  catalogueQuickJoinCodePlaceholder: 'e.g. M4SA7K2P',
  catalogueQuickJoinNameLabel: 'Your nickname',
  catalogueQuickJoinNamePlaceholder: 'Guest name',
  catalogueQuickJoinSubmit: 'Request to join',
  catalogueQuickJoinError: 'Enter a valid room code (at least 4 characters).',
  cataloguePlayerRange: '{min}–{max} players',
  cataloguePlayerExact: '{count} players',
  catalogueInfoOpen: 'Open information',
  catalogueInfoHiddenDealer: 'Hidden hands (host dealer)',
  catalogueInfoHiddenOwn: 'Hidden layout',
  catalogueModeTagOnline: 'Private room',
  catalogueModeTagBots: 'Bots',
  catalogueModeTagHotseat: 'Same device',

  // Game titles & descriptions (original names, no commercial brands)
  gameRaceBoardName: 'Crossroad Race',
  gameRaceBoardDesc:
    'Roll and guide your tokens along an original ring track, claiming safe squares to finish first.',
  gameCheckersName: 'Table Checkers',
  gameCheckersDesc:
    'Turn-based 8×8 draughts with forced captures and promotion on a clean tactile board.',
  gameChessName: 'Classic Chess',
  gameChessDesc:
    'Standard two-player chess with optional match clocks and keyboard board support.',
  gameFleetName: 'Hidden Fleet',
  gameFleetDesc:
    'Place your ships secretly on your own grid and take turns locating the rival fleet.',
  gameColorCardsName: 'Prism Deck',
  gameColorCardsDesc:
    'Original colour, symbol, and action card game built for lively 2–6 player tables.',

  // Trust & privacy notices (ADR-0002)
  noticeCardHostTitle: 'Hidden hand notice for card games',
  noticeCardHostBody:
    "The room host's device deals the cards. The host can see everyone's hand if they choose.",
  noticeFleetTitle: 'Hidden fleet layout notice',
  noticeFleetBody:
    'Your fleet layout stays on your device until the match ends. Both layouts are compared at the end.',
  noticePreJoinCheckbox:
    'I have read the game rules and the hidden-information notice above.',
  noticePreJoinRequired: 'Please acknowledge this notice before continuing.',

  // Lobby & Pre-join
  lobbyTitle: 'Private room',
  lobbyCodeLabel: 'Room code',
  lobbyGameLabel: 'Selected game',
  lobbyGameSelectLabel: 'Switch room game',
  lobbyInviteSectionTitle: 'Invite and join',
  lobbyInviteHint:
    'Invite secrets travel only in the URL fragment (#); they are never sent to a server and are stripped from the address bar immediately after reading.',
  lobbyCopyCode: 'Copy code',
  lobbyCopyInvite: 'Copy preview invite link',
  lobbyInviteClearedNotice:
    'The invite secret was read into memory and removed from the address bar.',
  lobbySeatsTitle: 'Seats ({occupied}/{max})',
  lobbyAddBot: 'Add bot',
  lobbyRemoveSeat: 'Remove seat',
  lobbySeatEmpty: 'Open seat',
  lobbySeatWaiting: 'Waiting for a player',
  lobbyRoleHost: 'Host',
  lobbyRoleGuest: 'Guest',
  lobbyRoleBot: 'Bot',
  lobbyTagYou: 'You',
  lobbyTagReady: 'Ready',
  lobbyTagNotReady: 'Not ready',
  lobbyTagDisconnected: 'Disconnected',
  lobbyReadyToggle: 'Mark ready',
  lobbyUnreadyToggle: 'Not ready',
  lobbyStartMatch: 'Start match',
  lobbyStartNeedsReady: 'At least {min} players must be ready to start.',
  lobbyPreJoinTitle: 'Before joining the room',
  lobbyPreJoinSubtitle:
    'Confirm your nickname and review the trust notice for this game.',
  lobbyPreJoinRoomBadge: 'Room: {code}',
  lobbyPreJoinInviteBadge: 'Invite link verified (preview)',
  lobbyPreJoinSubmit: 'Take a seat',
  lobbyOpenErrorDemo: 'Preview error states',

  // Demo connection simulator
  demoSimTitle: 'Preview connection state switcher',
  demoSimHelp:
    'These controls exist only to exercise UI states on the local fake adapter.',
  demoSimLabel: 'Connection state',

  // Connection states (8 required states)
  connDirectLabel: 'Direct P2P',
  connDirectDetail:
    'Players are connected directly over a WebRTC data channel (preview).',
  connRelayLabel: 'Relay',
  connRelayDetail:
    'Direct setup did not succeed; using the quota-capped WebSocket relay (preview).',
  connManualLabel: 'Manual exchange',
  connManualDetail:
    'Connecting via serverless offer/answer code exchange (preview).',
  connLocalLabel: 'Local play',
  connLocalDetail:
    'Playing locally on this device or against local bots with no server.',
  connReconnectingLabel: 'Reconnecting',
  connReconnectingDetail:
    'Refreshing the network path; your seat and recent moves are preserved.',
  connPausedLabel: 'Match paused',
  connPausedDetail: 'Waiting for {player} to return to the table.',
  connQuotaLabel: 'Daily quota used up',
  connQuotaDetail:
    'Free server quota is exhausted. New rooms and relay pause until 00:00 UTC.',
  connRelayDisabledLabel: 'Relay disabled',
  connRelayDisabledDetail:
    'WebSocket relay is temporarily turned off to protect free quota.',

  // Quota & Relay guidance (ADR-0006, ADR-0007)
  quotaStillWorksTitle: 'What still works right now',
  quotaStillWorksDirect: 'Direct P2P matches that are already running',
  quotaStillWorksLocal: 'Local games on this device',
  quotaStillWorksBots: 'Offline matches against bots',
  quotaResetNote:
    'The free plan never upgrades automatically and incurs no charges. Server features resume after 00:00 UTC.',
  relayDisabledActionsHint:
    'You can retry a direct connection, switch to serverless manual mode, or play locally with bots.',

  // Manual exchange UI (ADR-0008)
  manualTitle: 'Serverless manual connection (preview)',
  manualLimitWarning:
    'Serverless manual connection does not work on every network. If it fails, try joining with a room code.',
  manualSecurityNote:
    'Exchange codes contain network addresses and connection secrets. Send them only to the person you want to play with; they are single-use and never stored or logged.',
  manualConstraintsList:
    'Both sides must keep the page open during the exchange. There is no room code, late join, automatic reconnect, or host migration; reloading resets the connection.',
  manualCreateOffer: 'Generate preview offer code',
  manualOfferLabel: 'Offer code (single-use, preview)',
  manualAnswerLabel: "Guest's answer code",
  manualAnswerPlaceholder: 'Paste answer code here',
  manualApplyAnswer: 'Apply answer',
  manualConnectedNotice: 'Preview manual exchange complete.',

  // Table shell & Lazy Game Slot
  tableLoadingSlot: 'Loading game module…',
  tableSlotError: 'Could not load the game module. Try again.',
  tableTurnLabel: 'Turn: {player}',
  tableRoundLabel: 'Round {round}',
  tableOpenSettings: 'Table settings',
  tableLeaveMatch: 'Leave table',
  tableLeaveDialogTitle: 'Leave the current table?',
  tableLeaveDialogBody:
    'Leaving exits this preview match. You can open a fresh table from the catalogue any time.',
  tableLeaveDialogConfirm: 'Leave table',
  tablePausedTitle: 'Waiting for a player',
  tablePausedBody:
    '{player} lost connection. The match is paused briefly; if they do not return, you can end the match or switch to local play.',
  tableEndMatchNow: 'End match',
  tableDemoSlotHeading: 'Preview game slot (dynamically loaded)',
  tableDemoSlotHint:
    'This slot dynamically imports the game module via import() once engine packages land. Use arrow keys plus Enter/Space (or click) to claim a square and finish a preview match.',
  tableDemoSlotMoveCount: 'Preview moves: {count} / {target}',
  tableDemoSlotCompleteMatch: 'Finish preview match and view result',
  tableDemoSlotBoardLabel: 'Preview 3×3 game board',
  tableDemoSlotCellLabel: 'Square {coord}, {state}',
  tableDemoSlotCellEmpty: 'empty',
  tableDemoSlotCellClaimed: 'claimed by {player}',
  tableDemoSlotLastMove: 'Last move: {player} → {coord}',

  // Result screen
  resultTitle: 'Match result',
  resultWinnerHeading: 'Winner: {player}',
  resultDrawHeading: 'Match ended in a draw',
  resultEndedEarlyHeading: 'Match ended early',
  resultDemoNote:
    'This screen displays sample match results produced by the local preview game slot.',
  resultStandingsTitle: 'Table summary',
  resultScoreLabel: '{score} pts',
  resultRematch: 'Rematch',
  resultChangeGame: 'Change game',
  resultLeaveRoom: 'Leave room',

  // Settings screen
  settingsTitle: 'Settings',
  settingsSubtitle:
    'Preferences stay locally on this device. There is no analytics, tracking, or server sync.',
  settingsProfileTitle: 'Player defaults',
  settingsNicknameLabel: 'Default nickname',
  settingsNicknameHint:
    'Used as your initial name when creating or joining a room.',
  settingsAppearanceTitle: 'Appearance and accessibility',
  settingsLanguageLabel: 'Language',
  settingsLanguageTr: 'Türkçe',
  settingsLanguageEn: 'English',
  settingsThemeLabel: 'Theme',
  settingsThemeDark: 'Dark table',
  settingsThemeLight: 'Warm linen',
  settingsReducedMotionLabel: 'Reduced motion',
  settingsReducedMotionHint:
    'Disables transitions and animations. Defaults to your system setting.',
  settingsSoundLabel: 'In-game sound cues',
  settingsSoundHint: 'Stores your preference for turn and table cues.',
  settingsConnectivityTitle: 'Connectivity and privacy',
  settingsRelayPrefLabel: 'Allow relay fallback when direct P2P fails',
  settingsRelayPrefHint:
    'Direct P2P exposes network metadata to peers; the quota-capped relay acts as fallback when available.',
  settingsStorageTitle: 'Local storage',
  settingsStorageIndexedDb:
    'Preferences are persisted in IndexedDB in this browser.',
  settingsStorageFallback:
    'IndexedDB is unavailable here; preferences are kept in memory for this session only.',
  settingsResetButton: 'Reset preferences',
  settingsResetDialogTitle: 'Reset all preferences?',
  settingsResetDialogBody:
    'Language, theme, motion, and nickname settings will return to their defaults.',
  settingsResetSuccess: 'Preferences reset to defaults.',
  settingsAboutLink: 'About, licence, and source code',

  // About / Legal screen (AGPL-3.0-only with attribution term)
  aboutTitle: 'About and Legal',
  aboutSubtitle:
    'Free software licence, attribution notice, and source code access.',
  aboutCopyrightLine: 'Masa, Copyright (C) 2026 frudotz',
  aboutAttributionLine: 'Based on Masa by frudotz',
  aboutLicenceHeading: 'Licence',
  aboutLicenceBody:
    'This software is licensed under the GNU Affero General Public License version 3 (GNU AGPL-3.0) with an attribution term. Users interacting with a modified version over a network are entitled to receive the corresponding source code.',
  aboutWarrantyHeading: 'No warranty',
  aboutWarrantyBody:
    'This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.',
  aboutSourceHeading: 'Source code',
  aboutSourceBody:
    'You can inspect or obtain the source code using the link below (the page never fetches this URL automatically):',
  aboutSourceLinkLabel: 'Open GitHub repository',
  aboutPrivacyHeading: 'Privacy and zero-cost commitment',
  aboutPrivacyBody:
    'No mandatory accounts, ads, or trackers. UI preferences remain on your device, and invite secrets are cleared from the address bar immediately after being read from the URL fragment.',

  // Error screens
  errorHeadingGeneric: 'Something went wrong',
  errorRoomNotFoundTitle: 'Room not found',
  errorRoomNotFoundBody:
    'This room code may have expired, been closed, or been mistyped.',
  errorRoomFullTitle: 'Room is full',
  errorRoomFullBody:
    'Every seat at this table is taken. You can open a new room or play locally.',
  errorVersionMismatchTitle: 'Version mismatch',
  errorVersionMismatchBody:
    "The room's rules version does not match this client. Reload and try again.",
  errorConnectionFailedTitle: 'Could not connect',
  errorConnectionFailedBody:
    'Neither direct P2P nor relay succeeded. Retry, switch to serverless manual mode, or play locally.',
  errorHostLostTitle: 'Host disconnected',
  errorHostLostBody:
    'The host did not return so this match cannot continue. You can start a new table from the catalogue.',
  errorQuotaExhaustedTitle: 'Daily free server quota used up',
  errorQuotaExhaustedBody:
    'New rooms and relay are paused until 00:00 UTC. The service never auto-upgrades to a paid plan.',
  errorOfflineTitle: 'You appear to be offline',
  errorOfflineBody:
    'Online rooms are unavailable right now. You can continue playing local and bot games.',
  errorNotFoundTitle: 'Page not found',
  errorNotFoundBody: 'The requested path does not exist in this app.',
  errorActionManual: 'Try manual connection',
  errorActionLocal: 'Switch to local play',
  errorSamplesTitle: 'All error states',

  // Toasts
  toastCodeCopied: 'Room code copied to clipboard.',
  toastInviteCopied: 'Preview invite link copied.',
  toastCopyFailed: 'Clipboard unavailable; copy the text manually.',
  toastBotAdded: 'Preview bot added to the table.',
  toastReadyUpdated: 'Ready state updated.',
  toastModeChanged: 'Preview connection state changed: {mode}',
} as const;
