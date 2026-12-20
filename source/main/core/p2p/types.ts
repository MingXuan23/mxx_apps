/**
 * Opt-in Serverless P2P Multiplayer Contract (WebRTC + Trystero Architecture)
 *
 * Designed for 2–4 players (sweet spot) up to ~8–12 players in Host-Authoritative Star mode.
 * Individual mini-apps opt into this interface without forcing P2P dependencies on offline apps.
 */

export type RoomVisibility = 'private' | 'public';

export type PeerRole = 'host' | 'guest';

export interface PeerInfo {
  peerId: string;
  displayName: string;
  role: PeerRole;
  joinedAt: number;
}

export interface P2PRoomConfig {
  appId: string;
  roomId?: string;
  visibility: RoomVisibility;
  maxPlayers: number;
  hostDisplayName: string;
}

export interface LobbyListing {
  roomId: string;
  appId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  updatedAt: number;
}

export interface P2PMessage<TPayload = unknown> {
  type: string;
  senderId: string;
  payload: TPayload;
  timestamp: number;
}

export type Unsubscribe = () => void;

export interface P2PTransport {
  /** Create a new room as Host. Returns the generated or custom Room ID. */
  createRoom(config: P2PRoomConfig): Promise<{ roomId: string; selfId: string }>;

  /** Join an existing room as Guest using its Room ID. */
  joinRoom(params: {
    appId: string;
    roomId: string;
    displayName: string;
  }): Promise<{ selfId: string }>;

  /** Leave the current room and close WebRTC peer connections. */
  leaveRoom(): Promise<void>;

  /** Send a typed message to all peers or a specific peerId. */
  send<TPayload>(type: string, payload: TPayload, targetPeerId?: string): void;

  /** Subscribe to incoming messages of a given type. */
  onMessage<TPayload>(
    type: string,
    handler: (message: P2PMessage<TPayload>) => void,
  ): Unsubscribe;

  /** Subscribe to peer list changes (join/leave). */
  onPeersChange(handler: (peers: PeerInfo[]) => void): Unsubscribe;

  /** Subscribe to active public rooms for a given mini-app (zero-backend lobby discovery). */
  subscribePublicLobby(
    appId: string,
    handler: (rooms: LobbyListing[]) => void,
  ): Unsubscribe;
}
