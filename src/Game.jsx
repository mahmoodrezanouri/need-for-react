import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RacingGame } from './game/engine.js';

const fa = (n) => Number(n || 0).toLocaleString('fa-IR');

const INITIAL_HUD = {
  speed: 0,
  nitro: 55,
  health: 100,
  score: 0,
  combo: 0,
  distance: 0,
  boosting: false,
  offRoad: false,
  time: 0,
};

function TouchPad({ engineRef, name, label, className = '' }) {
  const bind = {
    onPointerDown: (e) => {
      e.preventDefault();
      engineRef.current?.setControl(name, true);
    },
    onPointerUp: (e) => {
      e.preventDefault();
      engineRef.current?.setControl(name, false);
    },
    onPointerCancel: () => engineRef.current?.setControl(name, false),
    onPointerLeave: () => engineRef.current?.setControl(name, false),
    onContextMenu: (e) => e.preventDefault(),
  };
  return (
    <button type="button" className={`pad ${className}`} {...bind}>
      {label}
    </button>
  );
}

export default function Race({ best, onBest, onExit }) {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const bestRef = useRef(best);
  bestRef.current = best;
  const startBestRef = useRef(best);

  const [hud, setHud] = useState(INITIAL_HUD);
  const [phase, setPhase] = useState('playing'); // playing | paused | over
  const [result, setResult] = useState(null);
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem('nfr_muted') === '1';
    } catch {
      return false;
    }
  });
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const onBestRef = useRef(onBest);
  onBestRef.current = onBest;

  useEffect(() => {
    const engine = new RacingGame(canvasRef.current, {
      onState: (s) => setHud(s),
      onPause: (paused) => setPhase(paused ? 'paused' : 'playing'),
      onGameOver: (res) => {
        const isRecord = res.score > startBestRef.current && res.score > 0;
        setResult({ ...res, isRecord });
        setPhase('over');
        onBestRef.current?.(res.score);
      },
    });
    engineRef.current = engine;
    if (import.meta.env.DEV) window.__raceEngine = engine; // فقط برای دیباگ در حالت توسعه
    engine.setMuted(mutedRef.current);
    engine.start();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
    try {
      localStorage.setItem('nfr_muted', muted ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [muted]);

  const handleRestart = useCallback(() => {
    startBestRef.current = bestRef.current;
    setResult(null);
    setHud(INITIAL_HUD);
    setPhase('playing');
    engineRef.current?.start();
  }, []);

  const handlePause = useCallback(() => engineRef.current?.togglePause(), []);
  const handleResume = useCallback(() => engineRef.current?.resume(), []);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden && engineRef.current && !engineRef.current.paused && !engineRef.current.over) {
        engineRef.current.togglePause();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const speedPct = Math.min(100, (hud.speed / 420) * 100);
  const healthLow = hud.health <= 30;

  return (
    <div className="race">
      <canvas ref={canvasRef} className="race-canvas" />

      {/* ───── HUD ───── */}
      <div className="hud">
        <div className="hud-top">
          <div className="hud-card hud-score">
            <span className="hud-label">امتیاز</span>
            <b className="hud-value">{fa(hud.score)}</b>
            <span className="hud-sub">
              رکورد: {fa(Math.max(best, hud.score))} · مسافت: {fa(hud.distance)} م
            </span>
          </div>

          {hud.combo > 1 && (
            <div className="hud-combo" key={hud.combo}>
              زنجیره ×{fa(hud.combo)}
            </div>
          )}

          <div className="hud-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMuted((m) => !m)}
              aria-label="صدا"
              title="صدا"
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={handlePause}
              aria-label="توقف"
              title="توقف (P)"
              disabled={phase !== 'playing'}
            >
              ⏸
            </button>
          </div>
        </div>

        {hud.offRoad && phase === 'playing' && (
          <div className="hud-warn">⚠ خارج از جاده!</div>
        )}

        <div className="hud-bottom">
          <div className={`gauge ${hud.boosting ? 'boosting' : ''}`}>
            <div className="gauge-speed">
              <b>{fa(hud.speed)}</b>
              <span>km/h</span>
            </div>
            <div className="gauge-bar">
              <i style={{ width: `${speedPct}%` }} />
            </div>
          </div>

          <div className="bars">
            <div className="bar-row">
              <span className="bar-label">{healthLow ? '💔 سلامت' : '❤ سلامت'}</span>
              <div className={`bar health ${healthLow ? 'low' : ''}`}>
                <i style={{ width: `${hud.health}%` }} />
              </div>
              <span className="bar-num">{fa(Math.round(hud.health))}</span>
            </div>
            <div className="bar-row">
              <span className="bar-label">⚡ نیترو</span>
              <div className={`bar nitro ${hud.boosting ? 'active' : ''}`}>
                <i style={{ width: `${hud.nitro}%` }} />
              </div>
              <span className="bar-num">{fa(Math.round(hud.nitro))}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ───── کنترل لمسی ───── */}
      {/* چیدمان LTR است: گروه اول سمت چپ صفحه (گاز/ترمز/نیترو) و گروه دوم سمت راست (فرمان) */}
      <div className="touch-controls">
        <div className="touch-group touch-left">
          <TouchPad engineRef={engineRef} name="down" label="⏹" className="pad-brake" />
          <TouchPad engineRef={engineRef} name="nitro" label="⚡" className="pad-nitro" />
          <TouchPad engineRef={engineRef} name="up" label="▲" className="pad-gas" />
        </div>
        <div className="touch-group touch-right">
          <TouchPad engineRef={engineRef} name="left" label="◀" />
          <TouchPad engineRef={engineRef} name="right" label="▶" />
        </div>
      </div>

      {/* ───── توقف ───── */}
      {phase === 'paused' && (
        <div className="overlay">
          <div className="panel">
            <h2>توقف موقت</h2>
            <p className="panel-sub">برای ادامه دکمه زیر را بزن یا P / Esc را فشار بده.</p>
            <div className="panel-actions">
              <button type="button" className="btn btn-primary" onClick={handleResume}>
                ادامه مسابقه
              </button>
              <button type="button" className="btn" onClick={handleRestart}>
                شروع دوباره
              </button>
              <button type="button" className="btn btn-ghost" onClick={onExit}>
                خروج به منو
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───── پایان بازی ───── */}
      {phase === 'over' && result && (
        <div className="overlay">
          <div className="panel gameover">
            <p className="panel-kicker">ماشین داغون شد!</p>
            <h2>پایان مسابقه</h2>
            {result.isRecord && <div className="record">🏆 رکورد جدید!</div>}
            <div className="stats">
              <div>
                <span>امتیاز</span>
                <b>{fa(result.score)}</b>
              </div>
              <div>
                <span>مسافت</span>
                <b>{fa(result.distance)} م</b>
              </div>
              <div>
                <span>بیشترین سرعت</span>
                <b>{fa(result.topSpeed)} km/h</b>
              </div>
              <div>
                <span>بیشترین زنجیره</span>
                <b>×{fa(result.maxCombo)}</b>
              </div>
              <div>
                <span>زمان</span>
                <b>{fa(result.time)} ثانیه</b>
              </div>
              <div>
                <span>بهترین رکورد</span>
                <b>{fa(Math.max(best, result.score))}</b>
              </div>
            </div>
            <div className="panel-actions">
              <button type="button" className="btn btn-primary" onClick={handleRestart}>
                🏁 دوباره!
              </button>
              <button type="button" className="btn btn-ghost" onClick={onExit}>
                خروج به منو
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
