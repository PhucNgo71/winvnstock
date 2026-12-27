"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, History } from "lucide-react";
import { day, pct } from "./portfolioDisplay.mjs";
import "./strategyMarks.css";

const models = ["A56", "B63"];
const id = p => p.model + "-" + p.date;
const action = p => p.side === "buy" ? "Mua" : "Bán";
const caption = p => day(p.date) + " · " + p.model + " " + action(p);
const rowHeight = 24;

// Keep the recent CafeF window intact. Historical navigation uses a separate
// Vietcap price series, including dates older than the daily cache.
export function useStrategyMarks(strategy, symbol, recent) {
  const [enabled, setEnabled] = useState(models);
  const [archive, setArchive] = useState(null);
  const [selected, setSelected] = useState("");
  const supported = strategy?.symbol === symbol && symbol !== "VNINDEX";
  const showArchive = supported && archive === symbol && !!strategy.history?.length;
  const source = showArchive ? strategy.history : recent;
  const dates = new Map(source.map((r, i) => [r.date, i]));
  const events = supported ? (strategy.events || []).filter(p => enabled.includes(p.model))
    .sort((a, b) => a.date.localeCompare(b.date) || a.model.localeCompare(b.model)) : [];
  const available = events.filter(p => dates.has(p.date));
  const current = available.find(p => id(p) === selected) || available.at(-1);
  const focus = dates.get(current?.date) ?? source.length - 1;
  const first = showArchive ? Math.max(0, Math.min(focus - 14, source.length - 35)) : 0;
  const rows = showArchive ? source.slice(first, first + 35) : source;
  const visible = available.filter(p => dates.get(p.date) >= first && dates.get(p.date) < first + rows.length);
  const lanes = models.filter(model => visible.some(p => p.model === model));
  const marks = new Map();
  for (const p of visible) {
    if (!marks.has(p.date)) marks.set(p.date, []);
    marks.get(p.date).push(p);
  }
  const toggle = model => {
    setEnabled(old => old.includes(model) ? old.filter(x => x !== model) : [...old, model]);
    setSelected("");
  };
  const changeView = useArchive => {
    setArchive(useArchive ? symbol : null);
    setSelected("");
  };
  return {supported, showArchive, toggle, changeView, enabled, events, current, available, rows, marks, issue:strategy?.issue,
    setSelected, lanes, extra: lanes.length * rowHeight, hasHistory: !!strategy?.history?.length};
}

export function StrategyControls({view}) {
  const {enabled, toggle, available, current, events, showArchive, changeView, setSelected} = view;
  const index = available.indexOf(current);
  const last = events.at(-1);
  return <div className="wn-strategy-chart">
    <div className="ws-controls">
      <span>Mô phỏng</span>
      <div role="group" aria-label="Hiện tín hiệu trên biểu đồ" className="ws-models">
        {models.map(model => <button type="button" key={model} aria-pressed={enabled.includes(model)}
          onClick={() => toggle(model)}>
          {enabled.includes(model) && <Check size={13} aria-hidden="true"/>}{model}
        </button>)}
      </div>
      <div className="ws-key"><b className="wn-up">▲ Mua</b><b className="wn-down">▼ Bán</b></div>
      {view.hasHistory && <button type="button" className="ws-history" aria-pressed={showArchive}
        onClick={() => changeView(!showArchive)}>
        <History size={14} aria-hidden="true"/>{showArchive ? "Về phiên gần nhất" : "Lịch sử tín hiệu"}
      </button>}
    </div>
    {current ? <div className="ws-selection">
      <div className="ws-event">
        <div className="ws-picker">
          <button type="button" aria-label="Tín hiệu trước" disabled={index === 0}
            onClick={() => setSelected(id(available[index - 1]))}><ChevronLeft size={16}/></button>
          <select aria-label="Ngày tín hiệu mô phỏng" value={id(current)}
            onChange={e => setSelected(e.target.value)}>
            {available.slice().reverse().map(p => <option key={id(p)} value={id(p)}>{caption(p)}</option>)}
          </select>
          <button type="button" aria-label="Tín hiệu tiếp theo" disabled={index === available.length - 1}
            onClick={() => setSelected(id(available[index + 1]))}><ChevronRight size={16}/></button>
        </div>
        <b className={current.side === "buy" ? "wn-up" : "wn-down"}>
          {action(current)} · Tỷ trọng mô phỏng {pct(current.weight)}
        </b>
      </div>
      <p aria-live="polite">{current.reason} · <strong>{current.fillDate ?
        "Khớp mô phỏng " + day(current.fillDate) : "Chưa khớp mô phỏng"}</strong></p>
    </div> : <p>{!enabled.length ? "Đã ẩn tín hiệu của hai mô hình." :
      <>{view.issue && !showArchive ? view.issue + "." : "Không có tín hiệu mô phỏng trong khung này."}
        {last && !showArchive && <> Gần nhất {caption(last)}.</>}</>}</p>}
  </div>;
}

// Align each model's markers with the centre of the price chart's X-axis
// bands. Their own lanes keep simultaneous signals off the foreign-flow dots.
export function StrategyLanes({view, offset}) {
  if (!offset?.width || !view.rows.length) return null;
  const {left, width} = offset;
  const step = width / view.rows.length;
  return view.lanes.map((model, lane) => {
    const y = lane * rowHeight + 13;
    const signals = view.rows.flatMap((r, i) => {
      const p = view.marks.get(r.date)?.find(x => x.model === model);
      return p ? [{p, x: left + step * (i + .5)}] : [];
    });
    // Dense windows may put two signals only a few pixels apart. Spread
    // just their buttons and retain a leader to the actual session.
    const gap = Math.min(21, width / signals.length);
    let previous = left - gap / 2;
    return <g key={model}>
      <text x={left - 10} y={y + 4} textAnchor="end" fill="#1c4059" fontSize={11} fontWeight="700">{model}</text>
      <line x1={left} x2={left + width} y1={y} y2={y} stroke="#d9e3eb"/>
      {signals.map(({p, x}, i) => {
        const buy = p.side === "buy";
        const color = buy ? "#007548" : "#bf1c39";
        const pos = Math.min(left + width - (signals.length - i - .5) * gap, Math.max(previous + gap, x));
        previous = pos;
        const select = () => view.setSelected(id(p));
        return <g key={id(p)} className="ws-marker" role="button" tabIndex={0}
          aria-label={caption(p)} aria-pressed={p === view.current} onClick={select}
          onKeyDown={e => {if (e.key === "Enter" || e.key === " ") {e.preventDefault();select();}}}>
          <title>{caption(p) + " · " + pct(p.weight)}</title>
          <line x1={x} x2={pos} y1={y + 11} y2={y} stroke={color}/>
          <circle cx={pos} cy={y} r={9} fill="#fff" stroke={p === view.current ? color : "none"} strokeWidth={1.8}/>
          <path d="M0 -6 L6 5 H-6 Z" transform={"translate(" + pos + " " + y + ") rotate(" + (buy ? 0 : 180) + ")"}
            fill={color} stroke={color} strokeLinejoin="round"/>
          <circle cx={pos} cy={y} r={10} fill="transparent"/>
        </g>;
      })}
    </g>;
  });
}
