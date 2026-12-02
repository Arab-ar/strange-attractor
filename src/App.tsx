import { useEffect, useRef, useState, ReactNode, useCallback } from 'react';
import {
  Activity, Aperture, Camera, Circle, Cloud, Crosshair, Gauge, Layers,
  Maximize2, Minimize2, Pause, Play, RotateCcw, Shuffle, SlidersHorizontal, Sparkles,
  Square, Sun, X,
} from 'lucide-react';
import {
  AttractorEngine, DEFAULT_SETTINGS, GLOW_DEFAULTS, Settings, Telemetry, PhaseProj, RenderMode,
} from './engine/AttractorEngine';
import { SYSTEMS, QUALITY_PRESETS, PALETTES, SCENES, Quality } from './engine/systems';
import { AnalysisEngine, AnalysisStats } from './engine/analysis';

function Section({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <div className="sec">
      <div className="sec-title"><span className="grow">{title}</span>{tools && <span className="sec-tools">{tools}</span>}</div>
      {children}
    </div>
  );
}

function Slider({ name, value, min, max, step, onChange, digits = 2 }: {
  name: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; digits?: number;
}) {
  return (
    <div className="slider-row">
      <div className="slider-head"><span>{name}</span><span className="slider-val">{value.toFixed(digits)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

function Seg<T extends string | number>({ options, value, onChange }: {
  options: { v: T; label: ReactNode; title?: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map(o => (
        <button key={String(o.v)} title={o.title} onClick={() => onChange(o.v)} className={'seg-btn' + (o.v === value ? ' active' : '')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const IconBtn = ({ onClick, title, active, mini, children }: {
  onClick: () => void; title: string; active?: boolean; mini?: boolean; children: ReactNode;
}) => (
  <button onClick={onClick} title={title} className={'icon-btn' + (active ? ' active' : '') + (mini ? ' mini' : '')}>{children}</button>
);

const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lambdaRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<AttractorEngine | null>(null);
  const analysisRef = useRef<AnalysisEngine | null>(null);

  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS });
  const [systemId, setSystemId] = useState('lorenz');
  const [params, setParams] = useState<number[]>(SYSTEMS[0].params.map(p => p.def));
  const [tele, setTele] = useState<Telemetry>({ fps: 0, lambda: 0, simTime: 0 });
  const [error, setError] = useState<string | null>(null);
  const [isFs, setIsFs] = useState(false);
  const [ready, setReady] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [sceneIdx, setSceneIdx] = useState(0);

  const [ana, setAna] = useState<AnalysisStats>({ l1: 0, l2: 0, l3: 0, sum: 0, dky: 0 });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const sys = SYSTEMS.find(s => s.id === systemId)!;
  const sysRef = useRef(sys);
  sysRef.current = sys;

  const q = QUALITY_PRESETS[settings.quality];

  useEffect(() => {
    if (!canvasRef.current) return;
    try {
      const engine = new AttractorEngine(canvasRef.current, 'lorenz', DEFAULT_SETTINGS, t => { setTele(t); setReady(true); });
      engine.attachCanvases(lambdaRef.current, phaseRef.current);
      engineRef.current = engine;
      const analysis = new AnalysisEngine('lorenz');
      analysisRef.current = analysis;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WebGL 2 недоступен. Нужен свежий Chrome/Edge/Firefox и рабочая видеокарта.');
      setReady(true);
    }
    const bootFail = window.setTimeout(() => setReady(true), 3500);
    const poll = window.setInterval(() => {
      const a = analysisRef.current; if (!a) return;
      const s = settingsRef.current;
      a.setStepOpts({ paused: s.paused, dt: sysRef.current.dt, substeps: s.substeps, timeScale: s.timeScale });
      setAna(a.getStats());
    }, 200);
    return () => {
      window.clearTimeout(bootFail);
      window.clearInterval(poll);
      engineRef.current?.dispose(); engineRef.current = null;
      analysisRef.current?.dispose(); analysisRef.current = null;
    };
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    engineRef.current?.updateSettings(patch);
    setSettings(s => ({ ...s, ...patch }));
  }, []);

  const selectSystem = useCallback((id: string) => {
    const def = SYSTEMS.find(s => s.id === id)!;
    engineRef.current?.setSystem(id);
    analysisRef.current?.setSystem(id);
    setSystemId(id);
    const next = def.params.map(p => p.def);
    paramsRef.current = next;
    setParams(next);
  }, []);

  const setParam = (i: number, v: number) => {
    const next = paramsRef.current.map((old, j) => (j === i ? v : old));
    paramsRef.current = next;
    engineRef.current?.setParamTarget(i, v);
    analysisRef.current?.setParams(next);
    setParams(next);
  };

  const applyPreset = useCallback((values: number[]) => {
    const next = [...values];
    paramsRef.current = next;
    engineRef.current?.setParamsTarget(next);
    analysisRef.current?.setParams(next);
    setParams(next);
  }, []);

  const randomizeParams = () => {
    applyPreset(sys.params.map(p => Math.round((p.min + Math.random() * (p.max - p.min)) / p.step) * p.step));
  };

  const applyScene = useCallback((i: number) => {
    const sc = SCENES[i];
    const def = SYSTEMS.find(s => s.id === sc.system)!;
    engineRef.current?.setSystem(sc.system);
    analysisRef.current?.setSystem(sc.system);
    setSystemId(sc.system);
    const next = def.params.map(p => p.def);
    paramsRef.current = next;
    setParams(next);
    update({ palette: sc.palette });
    setSceneIdx(i);
  }, [update]);

  const autoScale = useCallback(() => {
    const s = settingsRef.current;
    const i = QUALITY_ORDER.indexOf(s.quality);
    if (tele.fps < 50) {
      if (i > 0) update({ quality: QUALITY_ORDER[i - 1] });
      else if (s.substeps > 1) update({ substeps: 1 });
    } else if (tele.fps > 58 && i < QUALITY_ORDER.length - 1) {
      update({ quality: QUALITY_ORDER[i + 1] });
    }
  }, [tele.fps, update]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  };

  useEffect(() => {
    const onFs = () => setIsFs(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const s = settingsRef.current;
      if (e.code === 'Space') { e.preventDefault(); update({ paused: !s.paused }); }
      else if (e.code === 'KeyC') update({ cinema: !s.cinema });
      else if (e.code === 'KeyF') toggleFullscreen();
      else if (e.code === 'KeyR') engineRef.current?.reframe();
      else if (e.code === 'KeyT') autoScale();
    };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onFs); window.removeEventListener('keydown', onKey); };
  }, [update, autoScale]);

  const cinema = settings.cinema;
  const chaos = tele.lambda > 0.02;
  const fpsClass = tele.fps >= 50 ? 'fps-good' : tele.fps >= 30 ? 'fps-warn' : 'fps-bad';
  const lmax = Math.max(0.05, Math.abs(ana.l1), Math.abs(ana.l2), Math.abs(ana.l3));
  const spectrum = [
    { name: 'λ₁', v: ana.l1, cls: ana.l1 > 0.005 ? 'pos' : ana.l1 < -0.005 ? 'neg' : 'zero' },
    { name: 'λ₂', v: ana.l2, cls: ana.l2 > 0.005 ? 'pos' : ana.l2 < -0.005 ? 'neg' : 'zero' },
    { name: 'λ₃', v: ana.l3, cls: ana.l3 > 0.005 ? 'pos' : ana.l3 < -0.005 ? 'neg' : 'zero' },
  ];

  return (
    <>
      <div className="stage"><canvas ref={canvasRef} /></div>

      {!cinema && !error && (
        <div className="hud">
          <header className="topbar">
            <div className="brand">
              <span className="pulse-dot" />
              <Aperture size={16} className="brand-icon" />
              <span className="brand-title">ATTRACTOR // OBSERVATORY</span>
              <span className="brand-sub">DEEP FIELD · RK4 · GPGPU</span>
            </div>
            <span className="sys-badge">{sys.name}</span>
            <div className="stats">
              <span className="stat">FPS <b className={fpsClass}>{tele.fps.toFixed(0)}</b></span>
              <span className="stat hide-small">ЧАСТИЦ <b>{(q.sim * q.sim).toLocaleString('ru-RU')}</b></span>
              <span className="stat hide-mid">D<sub>KY</sub> <b>{ana.dky.toFixed(2)}</b></span>
              <span className={'lambda-badge ' + (chaos ? 'chaos' : 'order')}>λ₁ {tele.lambda.toFixed(3)} · {chaos ? 'CHAOS' : 'ORDER'}</span>
              <button className="icon-btn mini panel-toggle" title="Панель системы" onClick={() => { setLeftOpen(v => !v); setRightOpen(false); }}><SlidersHorizontal size={14} /></button>
              <button className="icon-btn mini panel-toggle" title="Панель рендера" onClick={() => { setRightOpen(v => !v); setLeftOpen(false); }}><Activity size={14} /></button>
            </div>
          </header>

          <aside className={'panel panel-left' + (leftOpen ? ' open' : '')}>
            <Section title="Динамическая система · 12 аттракторов">
              <div className="sys-grid">
                {SYSTEMS.map(s => (
                  <button key={s.id} onClick={() => selectSystem(s.id)} className={'sys-card' + (s.id === systemId ? ' active' : '')}>
                    <div className="sys-name">{s.name}</div><div className="sys-ru">{s.ru}</div>
                  </button>
                ))}
              </div>
              <div className="chips">
                {sys.presets.map(p => <button key={p.name} className="chip" onClick={() => applyPreset(p.values)}>{p.name}</button>)}
              </div>
            </Section>

            <Section title="Сцены · ручной выбор">
              <div className="scene-list">
                {SCENES.map((s, i) => (
                  <button key={s.name} className={'scene-item' + (i === sceneIdx ? ' active' : '')} onClick={() => applyScene(i)}>
                    <span className="scene-name">{s.name}</span>
                    <span className="scene-sys">{SYSTEMS.find(x => x.id === s.system)?.name}</span>
                  </button>
                ))}
              </div>
              <div className="ana-hint" style={{ marginTop: 7 }}>Клик по сцене — переключить систему и палитру.</div>
            </Section>

            <Section title="Уравнения">
              <div className="formula">{sys.formula.map(f => <div key={f}>{f}</div>)}</div>
            </Section>

            <Section title="Коэффициенты · живой морфинг"
              tools={<>
                <IconBtn mini title="Случайные параметры" onClick={randomizeParams}><Shuffle size={12} /></IconBtn>
                <IconBtn mini title="Вернуть классику" onClick={() => applyPreset(sys.params.map(p => p.def))}><RotateCcw size={12} /></IconBtn>
              </>}>
              {sys.params.map((p, i) => (
                <Slider key={sys.id + p.symbol} name={p.symbol} value={params[i] ?? p.def} min={p.min} max={p.max} step={p.step} digits={3} onChange={v => setParam(i, v)} />
              ))}
            </Section>

            <Section title="Начальные условия">
              <div className="seed-row">
                <IconBtn title="Сфера" onClick={() => engineRef.current?.resetDistribution('sphere')}><Circle size={15} /></IconBtn>
                <IconBtn title="Куб" onClick={() => engineRef.current?.resetDistribution('cube')}><Square size={15} /></IconBtn>
                <IconBtn title="Гауссово облако" onClick={() => engineRef.current?.resetDistribution('cloud')}><Sparkles size={15} /></IconBtn>
                <span className="seed-note"><RotateCcw size={11} /> сброс посева</span>
              </div>
            </Section>
          </aside>

          <aside className={'panel panel-right' + (rightOpen ? ' open' : '')}>
            <Section title="Режим рендера">
              <Seg<RenderMode> value={settings.renderMode} onChange={v => update({ renderMode: v })}
                options={[
                  { v: 'cloud', label: <><Cloud size={13} />Облако</> },
                  { v: 'trails', label: <><Layers size={13} />Шлейфы</> },
                  { v: 'hybrid', label: <><Layers size={13} />Гибрид</> },
                ]} />
              <div style={{ marginTop: 9 }}>
                <Slider name="Яркость облака" value={settings.glow} min={0.2} max={2.5} step={0.02} onChange={v => update({ glow: v })} />
                <Slider name="Размер частиц" value={settings.pointSize} min={0.6} max={4} step={0.05} onChange={v => update({ pointSize: v })} />
                <Slider name="Толщина лент, px" value={settings.trailWidth} min={0.8} max={6} step={0.1} onChange={v => update({ trailWidth: v })} />
                <Slider name="Масштаб кадра" value={settings.viewScale} min={0.25} max={3} step={0.01} onChange={v => update({ viewScale: v })} />
              </div>
              <div className="perf-label">Плотность облака</div>
              <Seg<Quality> value={settings.quality} onChange={v => update({ quality: v })}
                options={QUALITY_ORDER.map(k => ({ v: k, label: QUALITY_PRESETS[k].label }))} />
              <button className="perf-auto" onClick={autoScale}><Gauge size={13} />Автоподбор под 60 FPS</button>
            </Section>

            <Section title="Свечение · защита от пересвета"
              tools={<IconBtn mini title="Вернуть спокойные настройки света" onClick={() => update({ ...GLOW_DEFAULTS })}><Sun size={12} /></IconBtn>}>
              <Slider name="Спад ярких пиков" value={settings.highlight} min={0} max={1.5} step={0.01} onChange={v => update({ highlight: v })} />
              <Slider name="Экспозиция" value={settings.exposure} min={0.2} max={2} step={0.01} onChange={v => update({ exposure: v })} />
              <Slider name="Bloom · порог" value={settings.bloomThreshold} min={0.4} max={2} step={0.01} onChange={v => update({ bloomThreshold: v })} />
              <Slider name="Bloom · сила" value={settings.bloomStrength} min={0} max={1.5} step={0.01} onChange={v => update({ bloomStrength: v })} />
              <Slider name="Bloom · радиус" value={settings.bloomRadius} min={0} max={1} step={0.01} onChange={v => update({ bloomRadius: v })} />
              <Slider name="Лучи из ядер" value={settings.godRays} min={0} max={0.6} step={0.01} onChange={v => update({ godRays: v })} />
              <Slider name="Горизонтальные стрики" value={settings.streak} min={0} max={0.6} step={0.01} onChange={v => update({ streak: v })} />
              <div className="spec-note">Пики выше 1.0 поджимаются до тонмаппинга: ядра остаются цветными, а не выгорают в белое.</div>
            </Section>

            <Section title="Палитра">
              <div className="palette-list">
                {PALETTES.map((p, i) => (
                  <button key={p.name} onClick={() => update({ palette: i })} className={'palette-btn' + (i === settings.palette ? ' active' : '')}>
                    <span className="swatch" style={{ background: p.dot }} />{p.name}
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Телеметрия · λ₁ (Бенеттин)">
              <div className="tele-head">
                <Activity size={13} color="#22d3ee" />
                <span className={'tele-val ' + (chaos ? 'chaos' : 'order')}>{tele.lambda.toFixed(4)}</span>
                <span className="tele-unit">1/ед. времени</span>
              </div>
              <canvas ref={lambdaRef} width={264} height={48} className="tele-canvas" />
              <div className="phase-head">
                <span className="sec-title">Фазовый портрет</span>
                <div className="phase-seg">
                  <Seg<PhaseProj> value={settings.phaseProj} onChange={v => update({ phaseProj: v })}
                    options={[{ v: 'xy', label: 'XY' }, { v: 'xz', label: 'XZ' }, { v: 'yz', label: 'YZ' }]} />
                </div>
              </div>
              <canvas ref={phaseRef} width={264} height={150} className="tele-canvas" />
            </Section>

            <Section title="Спектр Ляпунова · размерность">
              <div className="spectrum">
                {spectrum.map(s => (
                  <div className="spec-row" key={s.name}>
                    <span className="spec-name">{s.name}</span>
                    <div className="spec-track">
                      <span className="spec-zero" />
                      <span className={'spec-bar ' + s.cls}
                        style={{
                          width: (Math.abs(s.v) / lmax * 50).toFixed(1) + '%',
                          left: s.v >= 0 ? '50%' : undefined,
                          right: s.v < 0 ? '50%' : undefined,
                        }} />
                    </div>
                    <span className={'spec-val ' + s.cls}>{s.v.toFixed(3)}</span>
                  </div>
                ))}
              </div>
              <div className="spec-meta">
                <span>Σλ <b className={ana.sum < 0 ? 'neg' : 'pos'}>{ana.sum.toFixed(3)}</b> {ana.sum < 0 ? '· диссипация' : '· приток'}</span>
                <span>D<sub>KY</sub> <b>{ana.dky.toFixed(3)}</b></span>
              </div>
              <div className="spec-note">
                {ana.l1 > 0.005 && ana.l2 > 0.005 ? 'Гиперхаос: два растягивающих направления'
                  : ana.l1 > 0.005 ? 'Странный аттрактор: одно растягивающее направление'
                  : ana.l1 < -0.005 && ana.l2 < -0.005 ? 'Притягивающая точка или предельный цикл'
                  : 'Пограничный режим: показатели около нуля'}
              </div>
            </Section>
          </aside>

          <footer className="deck">
            <IconBtn title="Пауза [Space]" active={settings.paused} onClick={() => update({ paused: !settings.paused })}>
              {settings.paused ? <Play size={16} /> : <Pause size={16} />}
            </IconBtn>
            <div className="time-block">
              <div className="time-head"><span>ЗАМЕДЛЕНИЕ ВРЕМЕНИ</span><b>×{settings.timeScale.toFixed(2)}</b></div>
              <input type="range" min={0.1} max={3} step={0.01} value={settings.timeScale} onChange={e => update({ timeScale: parseFloat(e.target.value) })} />
            </div>
            <div className="substeps-block">
              <div className="sec-title">RK4 подшаги</div>
              <Seg<number> value={settings.substeps} onChange={v => update({ substeps: v })}
                options={[{ v: 1, label: '1' }, { v: 2, label: '2' }, { v: 3, label: '3' }, { v: 4, label: '4' }]} />
            </div>
            <div className="deck-divider" />
            <IconBtn title="Автоподбор масштаба под 60 FPS [T]" onClick={autoScale}><Gauge size={16} /></IconBtn>
            <IconBtn title="Вернуть камеру в кадр [R]" onClick={() => engineRef.current?.reframe()}><Crosshair size={16} /></IconBtn>
            <IconBtn title="Кинорежим [C]" onClick={() => update({ cinema: true })}><Camera size={16} /></IconBtn>
            <IconBtn title="Полный экран [F]" onClick={toggleFullscreen}>{isFs ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</IconBtn>
            <div className="hint">ЛКМ — орбита · колесо — зум · ПКМ — панорама · 2×клик — в кадр<br />Space — пауза · C — кино · R — в кадр · T — автомасштаб</div>
          </footer>
        </div>
      )}

      {cinema && !error && (
        <button className="cinema-exit" title="Выйти из кинорежима [C]" onClick={() => update({ cinema: false })}><X size={16} /></button>
      )}

      {error && (
        <div className="error-overlay"><div className="error-card"><div className="error-title">SYSTEM FAILURE</div>{error}</div></div>
      )}

      <div className={'boot' + (ready ? ' done' : '')}>
        <div className="boot-ring" />
        <div className="boot-title">ATTRACTOR // OBSERVATORY</div>
        <div className="boot-sub">CALIBRATING GPU · RK4 · LYAPUNOV SPECTRUM</div>
      </div>
    </>
  );
}