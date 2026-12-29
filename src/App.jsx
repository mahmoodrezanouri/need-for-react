import React, { useCallback, useState } from 'react';
import Race from './Game.jsx';

const fa = (n) => Number(n || 0).toLocaleString('fa-IR');

function readBest() {
  try {
    return Number(localStorage.getItem('nfr_best') || 0);
  } catch {
    return 0;
  }
}

const KEYS = [
  ['↑ / W', 'گاز'],
  ['↓ / S', 'ترمز'],
  ['← → / A D', 'فرمان'],
  ['Space / Shift', 'نیترو'],
  ['P / Esc', 'توقف'],
];

function Menu({ best, onStart }) {
  return (
    <div className="menu">
      <div className="menu-sun" aria-hidden="true" />
      <div className="menu-skyline" aria-hidden="true" />
      <div className="menu-floor" aria-hidden="true" />
      <div className="menu-content">
        <p className="menu-kicker">مسابقه خیابانی آرکید</p>
        <h1 className="menu-title">
          NEED <span>FOR</span> REACT
        </h1>
        <p className="menu-sub">
          گاز بده، از لای ترافیک لایی بکش، نیترو جمع کن و رکورد بزن!
        </p>

        <button type="button" className="btn btn-primary btn-big" onClick={onStart}>
          🏁 شروع مسابقه
        </button>

        {best > 0 && (
          <div className="menu-best">
            🏆 بهترین امتیاز شما: <b>{fa(best)}</b>
          </div>
        )}

        <div className="menu-keys">
          {KEYS.map(([k, label]) => (
            <div className="key-item" key={k}>
              <kbd>{k}</kbd>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="menu-tip">
          نکته: عبور از کنار ماشین‌ها «عبور نزدیک» حساب میشه و امتیاز زنجیره‌ای و کمی نیترو
          بهت میده. برخورد سنگین سلامتت رو کم می‌کنه!
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState('menu');
  const [best, setBest] = useState(readBest);

  const onBest = useCallback((score) => {
    setBest((prev) => {
      const next = Math.max(prev, score || 0);
      try {
        localStorage.setItem('nfr_best', String(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  return (
    <div className="app">
      {screen === 'menu' ? (
        <Menu best={best} onStart={() => setScreen('game')} />
      ) : (
        <Race best={best} onBest={onBest} onExit={() => setScreen('menu')} />
      )}
    </div>
  );
}
