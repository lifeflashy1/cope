
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Player, Tournament, Card } from './types';
import { 
  createDeck, 
  shuffleDeck, 
  calculateScore, 
  hashSeed,
} from './services/gameEngine';
// Fixed: Constants are imported from ./constants instead of gameEngine
import {
  MIN_BET,
  INITIAL_CHIPS,
  MAX_PLAYERS
} from './constants';
import { geminiService } from './services/geminiService';
import CardUI from './components/CardUI';

const App: React.FC = () => {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [activePlayerIndex, setActivePlayerIndex] = useState<number>(-1);
  const [history, setHistory] = useState<string[]>([]);
  const [dealerCommentary, setDealerCommentary] = useState<string>("Welcome to AceHigh. Create a tournament to begin.");
  const [deck, setDeck] = useState<Card[]>([]);
  const [currentSeed, setCurrentSeed] = useState<string>("");
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Use ReturnType<typeof setTimeout> instead of NodeJS.Timeout for cross-environment compatibility
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const log = (msg: string) => setHistory(prev => [msg, ...prev].slice(0, 10));

  const updateCommentary = async (event: string, context: any) => {
    const comment = await geminiService.getDealerCommentary(event, context);
    setDealerCommentary(comment);
  };

  const createTournament = async () => {
    const seed = Math.random().toString(36).substring(2, 15);
    const commitment = await hashSeed(seed);
    setCurrentSeed(seed);

    const newTournament: Tournament = {
      id: Date.now().toString(),
      status: 'lobby',
      players: [],
      currentRound: 0,
      maxRounds: 5,
      seedCommitment: commitment,
      dealer: {
        id: 'dealer',
        name: 'The Dealer',
        chips: Infinity,
        bet: 0,
        hand: [],
        status: 'waiting',
        isDealer: true
      }
    };
    setTournament(newTournament);
    updateCommentary("New tournament created", {});
    log("Tournament lobby opened.");
  };

  const joinTournament = (name: string) => {
    if (!tournament || tournament.players.length >= MAX_PLAYERS) return;
    const newPlayer: Player = {
      id: Math.random().toString(36).substring(7),
      name,
      chips: INITIAL_CHIPS,
      bet: MIN_BET,
      hand: [],
      status: 'waiting',
      isDealer: false
    };
    setTournament(prev => prev ? ({
      ...prev,
      players: [...prev.players, newPlayer]
    }) : null);
    log(`${name} joined the lobby.`);
  };

  const startRound = useCallback(async () => {
    if (!tournament || isProcessing) return;
    setIsProcessing(true);

    const fullDeck = createDeck();
    const shuffled = shuffleDeck(fullDeck, currentSeed);
    let deckPtr = 0;

    const draw = () => shuffled[deckPtr++];

    const updatedPlayers = tournament.players.map(p => {
      if (p.status === 'out') return p;
      return {
        ...p,
        hand: [draw(), draw()],
        status: 'playing' as const
      };
    });

    const updatedDealer = {
      ...tournament.dealer,
      hand: [draw(), draw()],
      status: 'playing' as const
    };

    setDeck(shuffled.slice(deckPtr));
    setTournament(prev => prev ? ({
      ...prev,
      status: 'active',
      currentRound: prev.currentRound + 1,
      players: updatedPlayers,
      dealer: updatedDealer
    }) : null);

    setActivePlayerIndex(0);
    setIsProcessing(false);
    updateCommentary("Dealing the cards", { playerCount: updatedPlayers.length });
    log(`Round ${tournament.currentRound + 1} started.`);
  }, [tournament, currentSeed, isProcessing]);

  const handleHit = () => {
    if (!tournament || activePlayerIndex < 0 || isProcessing) return;
    
    const currentPlayer = tournament.players[activePlayerIndex];
    if (currentPlayer.status !== 'playing') return;

    const newCard = deck[0];
    const newHand = [...currentPlayer.hand, newCard];
    const score = calculateScore(newHand);

    const updatedPlayers = [...tournament.players];
    updatedPlayers[activePlayerIndex] = {
      ...currentPlayer,
      hand: newHand,
      status: score > 21 ? 'bust' : 'playing'
    };

    setDeck(prev => prev.slice(1));
    setTournament(prev => prev ? ({ ...prev, players: updatedPlayers }) : null);

    if (score > 21) {
      log(`${currentPlayer.name} busts!`);
      moveToNextPlayer();
    }
  };

  const handleStand = () => {
    if (!tournament || activePlayerIndex < 0) return;
    const updatedPlayers = [...tournament.players];
    updatedPlayers[activePlayerIndex] = {
      ...updatedPlayers[activePlayerIndex],
      status: 'stand'
    };
    setTournament(prev => prev ? ({ ...prev, players: updatedPlayers }) : null);
    moveToNextPlayer();
  };

  const moveToNextPlayer = () => {
    setActivePlayerIndex(prev => {
      const next = prev + 1;
      if (next >= (tournament?.players.length || 0)) {
        setTimeout(processDealerTurn, 1000);
        return -1;
      }
      return next;
    });
  };

  const processDealerTurn = async () => {
    if (!tournament) return;
    setIsProcessing(true);

    let currentDealer = tournament.dealer;
    let currentDeck = [...deck];

    while (calculateScore(currentDealer.hand) < 17) {
      currentDealer = {
        ...currentDealer,
        hand: [...currentDealer.hand, currentDeck[0]]
      };
      currentDeck = currentDeck.slice(1);
    }

    const dealerScore = calculateScore(currentDealer.hand);
    const finalPlayers = tournament.players.map(p => {
      if (p.status === 'out') return p;
      const pScore = calculateScore(p.hand);
      let newChips = p.chips;
      
      if (p.status === 'bust') {
        newChips -= p.bet;
      } else if (dealerScore > 21 || pScore > dealerScore) {
        newChips += p.bet;
      } else if (pScore < dealerScore) {
        newChips -= p.bet;
      }

      return {
        ...p,
        chips: newChips,
        status: newChips < MIN_BET ? 'out' as const : 'waiting' as const
      };
    });

    setDeck(currentDeck);
    setTournament(prev => prev ? ({
      ...prev,
      players: finalPlayers,
      dealer: { ...currentDealer, status: 'waiting' as const },
      revealedSeed: currentSeed
    }) : null);

    setIsProcessing(false);
    updateCommentary("Dealer reveals", { dealerScore });
    log("Round ended. Chips updated.");

    // Generate new seed for next round
    const nextSeed = Math.random().toString(36).substring(2, 15);
    const commitment = await hashSeed(nextSeed);
    setCurrentSeed(nextSeed);
    setTournament(prev => prev ? ({ ...prev, seedCommitment: commitment }) : null);
  };

  useEffect(() => {
    if (activePlayerIndex !== -1) {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        handleStand();
      }, 30000); // 30s timeout
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [activePlayerIndex]);

  const currentPlayer = tournament?.players[activePlayerIndex];

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 min-h-screen">
      {/* Header */}
      <header className="flex justify-between items-center mb-12">
        <div>
          <h1 className="text-4xl font-bold gold-text font-serif italic">AceHigh</h1>
          <p className="text-slate-400 text-sm tracking-widest uppercase">Blackjack Tournament Engine</p>
        </div>
        {!tournament ? (
          <button 
            onClick={createTournament}
            className="bg-amber-500 hover:bg-amber-600 text-slate-900 px-6 py-2 rounded-full font-bold transition-all shadow-lg hover:shadow-amber-500/20"
          >
            Create Tournament
          </button>
        ) : (
          <div className="text-right">
            <p className="text-xs text-slate-500 uppercase">Status</p>
            <p className="text-amber-400 font-mono">{tournament.status.toUpperCase()}</p>
          </div>
        )}
      </header>

      {!tournament ? (
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <i className="fa-solid fa-spade text-6xl text-slate-700 mb-6"></i>
          <h2 className="text-2xl font-light text-slate-400">Ready to deal? Initialize a new tournament.</h2>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Game Area */}
          <div className="lg:col-span-2 space-y-8">
            {/* Dealer Row */}
            <div className="bg-slate-800/50 p-6 rounded-2xl border border-slate-700">
              <div className="flex justify-between items-center mb-4">
                <span className="text-xs font-bold uppercase text-slate-400 tracking-wider">The Dealer</span>
                <span className="text-amber-400 font-mono">{tournament.dealer.hand.length > 0 ? calculateScore(tournament.dealer.hand) : '--'}</span>
              </div>
              <div className="flex gap-2 min-h-[128px] justify-center">
                {tournament.dealer.hand.map((card, i) => (
                  <CardUI key={i} card={card} hidden={tournament.status === 'active' && i === 0} />
                ))}
              </div>
            </div>

            {/* Commentary Bar */}
            <div className="bg-indigo-900/40 p-4 rounded-xl border-l-4 border-indigo-500 italic text-indigo-100 flex items-start gap-4 shadow-inner">
               <i className="fa-solid fa-quote-left text-indigo-400 mt-1"></i>
               <p className="text-lg">{dealerCommentary}</p>
            </div>

            {/* Active Table */}
            <div className="bg-emerald-900/20 p-8 rounded-3xl border-2 border-emerald-800/30 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500/20"></div>
              {tournament.status === 'lobby' ? (
                <div className="text-center py-12">
                   <h3 className="text-2xl font-bold mb-6">Tournament Lobby</h3>
                   <div className="flex gap-2 justify-center flex-wrap mb-8">
                      {tournament.players.map(p => (
                        <div key={p.id} className="bg-slate-800 px-4 py-2 rounded-full border border-slate-600">
                          {p.name}
                        </div>
                      ))}
                      {tournament.players.length < MAX_PLAYERS && (
                        <button 
                          onClick={() => joinTournament(`Player ${tournament.players.length + 1}`)}
                          className="bg-slate-700 hover:bg-slate-600 px-4 py-2 rounded-full border border-slate-500 border-dashed"
                        >
                          + Add AI/Local Player
                        </button>
                      )}
                   </div>
                   {tournament.players.length >= 2 && (
                     <button 
                       onClick={startRound}
                       className="bg-emerald-500 hover:bg-emerald-600 text-white px-10 py-3 rounded-full font-bold text-lg transition-all"
                     >
                       Begin Round 1
                     </button>
                   )}
                </div>
              ) : (
                <div className="space-y-12">
                   {/* Current Player Focus */}
                   {currentPlayer && (
                     <div className="text-center animate-in fade-in duration-500">
                        <p className="text-amber-400 font-bold mb-2 uppercase tracking-tighter">Your Turn: {currentPlayer.name}</p>
                        <div className="flex gap-4 justify-center mb-8">
                          {currentPlayer.hand.map((card, i) => (
                            <CardUI key={i} card={card} />
                          ))}
                        </div>
                        <div className="flex gap-4 justify-center">
                          <button 
                            onClick={handleHit}
                            disabled={isProcessing}
                            className="bg-white text-slate-900 px-8 py-3 rounded-full font-bold hover:bg-slate-200 transition-all flex items-center gap-2"
                          >
                            <i className="fa-solid fa-plus"></i> Hit
                          </button>
                          <button 
                            onClick={handleStand}
                            disabled={isProcessing}
                            className="bg-slate-700 text-white px-8 py-3 rounded-full font-bold hover:bg-slate-600 transition-all flex items-center gap-2"
                          >
                            <i className="fa-solid fa-hand"></i> Stand
                          </button>
                        </div>
                     </div>
                   )}

                   {!currentPlayer && tournament.status === 'active' && (
                      <div className="text-center py-8">
                        <button 
                          onClick={startRound}
                          className="bg-amber-500 hover:bg-amber-600 text-slate-900 px-10 py-3 rounded-full font-bold"
                        >
                          Next Round
                        </button>
                      </div>
                   )}
                </div>
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Player Rankings */}
            <div className="bg-slate-800 p-6 rounded-2xl border border-slate-700">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                <i className="fa-solid fa-trophy text-amber-500"></i>
                Rankings
              </h3>
              <div className="space-y-3">
                {tournament.players.sort((a,b) => b.chips - a.chips).map((p, idx) => (
                  <div key={p.id} className={`flex justify-between items-center p-2 rounded ${idx === 0 ? 'bg-amber-500/10 border border-amber-500/20' : ''}`}>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-500 w-4">{idx + 1}.</span>
                      <span className={p.status === 'out' ? 'line-through text-slate-600' : ''}>{p.name}</span>
                    </div>
                    <span className="font-mono text-emerald-400">${p.chips}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Provable Fairness */}
            <div className="bg-slate-800 p-6 rounded-2xl border border-slate-700">
              <h3 className="text-sm font-bold mb-4 uppercase text-slate-500">Provable Fairness</h3>
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] text-slate-500 block mb-1">SHA-256 COMMITMENT</label>
                  <p className="font-mono text-[10px] break-all bg-black/30 p-2 rounded text-indigo-400">
                    {tournament.seedCommitment}
                  </p>
                </div>
                {tournament.revealedSeed && (
                  <div>
                    <label className="text-[10px] text-slate-500 block mb-1">REVEALED SEED (PREVIOUS)</label>
                    <p className="font-mono text-[10px] break-all bg-black/30 p-2 rounded text-emerald-400">
                      {tournament.revealedSeed}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* History Log */}
            <div className="bg-slate-800 p-6 rounded-2xl border border-slate-700 h-[300px] flex flex-col">
               <h3 className="text-sm font-bold mb-4 uppercase text-slate-500">Event History</h3>
               <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                  {history.map((log, i) => (
                    <div key={i} className="text-xs text-slate-400 border-b border-slate-700/50 pb-2">
                      <span className="text-slate-600 mr-2">{'>'}</span>
                      {log}
                    </div>
                  ))}
               </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Footer Info */}
      <footer className="mt-12 text-center text-slate-500 text-xs">
         <p>AceHigh Protocol &copy; 2024 • Powered by Gemini AI • Deterministic Shuffling Enabled</p>
      </footer>
    </div>
  );
};

export default App;
