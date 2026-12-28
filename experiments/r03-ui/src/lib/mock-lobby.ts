// MOCK DATA — Phase 0 UI PoC only. No live signaling or WebRTC connection.

export interface MockSeat {
  readonly id: string;
  readonly name: string;
  readonly symbol: 'disc' | 'diamond' | 'square' | 'triangle';
  readonly isHost: boolean;
  readonly isSelf: boolean;
  ready: boolean;
  readonly connection: 'direct' | 'waiting';
}

export interface MockLobbyState {
  readonly isMock: true;
  readonly roomCode: string;
  readonly demoInviteCapability: string;
  selectedGameId: string;
  seats: MockSeat[];
}

export function createMockLobbyState(roomCode: string): MockLobbyState {
  return {
    isMock: true,
    roomCode: roomCode.toUpperCase(),
    // Synthetic non-secret placeholder token used only to verify URL fragment stripping
    demoInviteCapability: 'mock-cap-r03-placeholder',
    selectedGameId: 'checkers',
    seats: [
      {
        id: 'mock-seat-1',
        name: 'Arda (You)',
        symbol: 'disc',
        isHost: true,
        isSelf: true,
        ready: false,
        connection: 'direct'
      },
      {
        id: 'mock-seat-2',
        name: 'Deniz',
        symbol: 'diamond',
        isHost: false,
        isSelf: false,
        ready: true,
        connection: 'direct'
      },
      {
        id: 'mock-seat-3',
        name: 'Open seat',
        symbol: 'square',
        isHost: false,
        isSelf: false,
        ready: false,
        connection: 'waiting'
      }
    ]
  };
}
