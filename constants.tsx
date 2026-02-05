
import React from 'react';

// Use React.ReactNode instead of JSX.Element to avoid namespace errors
export const SUIT_ICONS: Record<string, React.ReactNode> = {
  hearts: <span className="text-red-500">♥</span>,
  diamonds: <span className="text-red-500">♦</span>,
  clubs: <span className="text-slate-200">♣</span>,
  spades: <span className="text-slate-200">♠</span>,
};

export const INITIAL_CHIPS = 1000;
export const MIN_BET = 50;
export const MAX_PLAYERS = 10;
