
export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface Card {
  suit: Suit;
  rank: Rank;
  value: number;
}

export interface Player {
  id: string;
  name: string;
  chips: number;
  bet: number;
  hand: Card[];
  status: 'playing' | 'stand' | 'bust' | 'blackjack' | 'waiting' | 'out';
  isDealer: boolean;
}

export interface Tournament {
  id: string;
  status: 'lobby' | 'active' | 'finished';
  players: Player[];
  currentRound: number;
  maxRounds: number;
  seedCommitment: string;
  revealedSeed?: string;
  dealer: Player;
}

export interface GameState {
  tournament: Tournament | null;
  history: string[];
}
