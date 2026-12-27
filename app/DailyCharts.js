"use client";

import { useId, useMemo, useState } from "react";
import {
  Bar, CartesianGrid, Cell, ComposedChart, Customized, Line, ReferenceDot, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import {flowTurns} from "./flowTurns.mjs";
import FlowTurns,{Marker,direction} from "./FlowTurns";
import {StrategyControls, StrategyLanes, useStrategyMarks} from "./StrategyMarks";
import {pct} from "./portfolioDisplay.mjs";

const palette = {price:"#143853",ma20:"#b65a00",ma50:"#6141be",up:"#007548",down:"#bf1c39"};
const metrics = {
  foreign: { title: "Khối ngoại mua bán ròng", short: "Khối ngoại", unit: "tỷ đồng" },
  dealer: { title: "Tự doanh mua bán ròng", short: "Tự doanh", unit: "tỷ đồng" },
  turnover: { title: "Giá trị khớp lệnh", short: "GT khớp", unit: "tỷ đồng" },
  volume: { title: "Khối lượng khớp lệnh", short: "KL khớp", unit: "đơn vị" },
};
const axis = { axisLine: false, tickLine: false, tick: { fill: "#405567", fontSize: 11 }, tickMargin: 6 };
const margin = { top: 10, right: 8, bottom: 6, left: 0 };
const cursor = { stroke: "#8c8a7e", strokeDasharray: "3 3" };
const finite = Number.isFinite;
const day = date => date.split("-").reverse().join("/");
const number = (value, digits = 2) => finite(value)
  ? value.toLocaleString("vi-VN", { maximumFractionDigits: digits }) : "—";
const shortValue = value => Math.abs(value) >= 1e9 ? number(value / 1e9, 1) + " tỷ"
  : Math.abs(value) >= 1e6 ? number(value / 1e6, 1) + " tr"
    : Math.abs(value) >= 1e3 ? number(value, 0) : number(value, 4);

// Calculate on the whole available history before slicing the display window.
function average(prices, index, length) {
  if (index + 1 < length) return null;
  let total = 0;
  for (let i = index - length + 1; i <= index; i++) {
    if (!finite(prices[i])) return null;
    total += prices[i];
  }
  return total / length;
}

function chartRows(bars, marketBars, isIndex) {
  const market = new Map(marketBars.map(row => [row.date, row]));
  const prices = bars.map(row => finite(row.adjusted) ? row.adjusted
    : isIndex && finite(row.close) ? row.close : null);
  return bars.map((row, index) => {
    const benchmark = market.get(row.date);
    return {
      date: row.date, price: prices[index], close: row.close,
      ma20: average(prices, index, 20), ma50: average(prices, index, 50),
      foreign: finite(row.foreign) ? row.foreign : null,
      dealer: finite(row.dealer) ? row.dealer : null,
      turnover: finite(row.turnover) ? row.turnover : null,
      volume: finite(row.volume) ? row.volume : null,
      marketChange: finite(benchmark?.close) && finite(benchmark.ref) && benchmark.ref > 0
        ? (benchmark.close / benchmark.ref - 1) * 100 : null,
    };
  });
}

function SessionTip({ active, payload, metric, isIndex }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const value = row[metric];
  const net = metric === "foreign" || metric === "dealer";
  const signed = net && value > 0;
  const rows = [
    [isIndex ? "Điểm số" : "Giá điều chỉnh", number(row.price), palette.price],
    ...(!isIndex && finite(row.close) && row.close !== row.price ? [["Đóng cửa", number(row.close)]] : []),
    ...("ma20" in row ? [["MA20", number(row.ma20), palette.ma20], ["MA50", number(row.ma50), palette.ma50]] : []),
    ...(metric ? [[metrics[metric].short, finite(value)
      ? (signed ? "+" : "") + number(value, 6) + (metric === "volume" ? "" : " tỷ") : "—",
    net && value < 0 ? palette.down : signed ? palette.up : palette.price]] : []),
    ...(!isIndex && finite(row.marketChange) ? [["VN-Index", (row.marketChange > 0 ? "+" : "") + number(row.marketChange) + "%"]] : []),
  ];
  return <div role="tooltip" className="rounded-xl border border-stone-200 bg-[#fffdf8] p-3 text-xs shadow-md">
    <p className="font-semibold text-[#183e33] mb-1.5">{day(row.date)}</p>
    {row.signals?.map(p => <div key={p.model} style={{color:p.side === "buy" ? palette.up : palette.down}}>
      <b>{p.model} · {p.side === "buy" ? "Mua" : "Bán"} · {pct(p.weight)}</b>
    </div>)}
    {row.turn&&<b style={{color:row.turn.up?palette.up:palette.down}}>{metrics[metric].short} · {direction(row.turn).toLowerCase()}</b>}
    {rows.map(([name, text, color]) => <div key={name} className="flex justify-between gap-3 leading-5">
      <span className="text-stone-600">{name}</span><strong style={{ color }}>{text}</strong>
    </div>)}
  </div>;
}

const switchClass = active => "rounded-lg px-3 py-2.5 text-xs font-medium transition-colors disabled:text-stone-400 " +
  (active ? "bg-[#183e33] text-white shadow-sm" : "text-stone-600 enabled:hover:bg-white");

export default function DailyCharts({ bars = [], symbol, marketBars = [], strategy }) {
  const [period, setPeriod] = useState(20);
  const [choice, setChoice] = useState("foreign");
  const syncId = useId();
  const isIndex = symbol === "VNINDEX";
  const series = useMemo(() => chartRows(bars, marketBars, isIndex), [bars, marketBars, isIndex]);
  const [selected,setSelected]=useState(null);
  const view=useStrategyMarks(strategy,symbol,series.slice(-period));
  const visible=view.rows;
  const supported=view.showArchive?[]:Object.keys(metrics).filter(key=>visible.some(row=>finite(row[key])));
  const metric=supported.includes(choice)?choice:supported[0];
  const net=metric==="foreign"||metric==="dealer";
  const all=useMemo(()=>flowTurns(series,metric),[series,metric]);
  const points=net ? all.filter(p=>p.date>=visible[0]?.date) : [];
  const turns=new Map(points.map(point=>[point.date,point]));
  const rows=visible.map(r=>({...r,turn:turns.get(r.date),signals:view.marks.get(r.date)}));
  const current=turns.get(selected)||points.at(-1);
  const name = isIndex ? "VN-Index" : symbol;
  const lines = [["price", isIndex ? "Điểm số" : "Giá điều chỉnh (đ)"]];
  if (!view.showArchive) lines.push(["ma20", "MA20"], ["ma50", "MA50"]);
  const hasPrice = rows.some(row => finite(row.price));
  const missing = rows.filter(row => row[metric] === null);
  const chart = { data: rows, syncId, accessibilityLayer: true, margin, style: { touchAction: "pan-y" } };
  const xAxis = { ...axis, dataKey: "date", scale: "band", tickFormatter: date => day(date).slice(0, 5), minTickGap: 22 };
  const yAxis = { ...axis, width: 62, tickCount: 5 };
  const tip = <SessionTip metric={metric} isIndex={isIndex} />;

  return <section aria-label={"Biểu đồ phiên " + name} className="wn-chart w-full min-w-0 rounded-2xl border border-stone-300/70 bg-white p-3 sm:p-5 tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-lg font-semibold text-[#183e33]">{name} · {view.showArchive ? "Lịch sử tín hiệu" : "Giá và dòng tiền"} <span className="text-xs text-slate-600 font-medium">· {view.showArchive ? "Vietcap" : "CafeF"}</span></h3>
        {rows.length > 0 && <p className="text-xs text-stone-500 mt-1">{rows.length} phiên · {day(rows[0].date)}
          {rows.length > 1 && " – " + day(rows.at(-1).date)}</p>}
      </div>
      <div role="group" aria-label="Số phiên hiển thị" className="inline-flex rounded-xl bg-stone-100 p-1">
        {[10, 20, 60].map(n => <button key={n} type="button" aria-pressed={!view.showArchive && period === n}
          className={switchClass(!view.showArchive && period === n)} onClick={() => {view.changeView(false);setPeriod(n);setSelected(null)}}>{n} phiên</button>)}
      </div>
    </div>
    {view.supported && <StrategyControls view={view}/>}
    {!rows.length ? <p className="py-10 text-sm text-center text-stone-500">Chưa có dữ liệu phiên hoàn tất.</p> : <>
      <div className="mt-5 mb-2 flex flex-wrap gap-x-4 gap-y-2 text-xs">
        {lines.map(([key, label]) => <span key={key} className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2" style={{ borderColor: palette[key], borderStyle: key === "ma50" ? "dashed" : "solid" }}/>
          {label}{!rows.some(row => finite(row[key])) && " —"}
        </span>)}
      </div>
      {net&&<FlowTurns points={points} point={current} select={setSelected} label={metrics[metric].short}/>}
      {hasPrice ? <div className="h-56 sm:h-64" style={view.extra ? {height:235+view.extra} : undefined}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart {...chart} margin={{...margin,top:margin.top+view.extra}} key={name + period + view.showArchive} aria-label="Diễn biến giá và trung bình động">
            <CartesianGrid key="price-grid" vertical={false} stroke="#e9e5dd" strokeDasharray="3 4"/>
            <XAxis key="x" {...xAxis} hide={!!metric}/>
            <YAxis key="y" {...yAxis} domain={([lo, hi]) => {
              const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.01 || 1;
              return [Math.max(0, lo - pad), hi + pad];
            }} tickFormatter={v => number(v, isIndex ? 2 : 0)}/>
            <Tooltip key="tip" cursor={cursor} filterNull={false} content={tip} isAnimationActive={false}/>
            {current&&<ReferenceLine key="active-turn" x={current.date} stroke="#62788c" strokeDasharray="3 4"/>}
            {[...view.marks.keys()].map(date=><ReferenceLine key={"model-"+date} x={date}
              stroke={date===view.current?.date?"#175d85":"#97aeba"} strokeDasharray="3 3"/>)}
            {lines.map(([key, label]) => <Line key={key} dataKey={key} name={label} type="linear"
              stroke={palette[key]} strokeWidth={key === "price" ? 2.5 : 1.7} strokeDasharray={key === "ma50" ? "5 3" : undefined}
              dot={rows.length <= 10 || rows.filter(row => finite(row[key])).length === 1 ? { r: 2, fill: palette[key] } : false}
              activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false}/>)}
            {rows.filter(r=>r.signals && !r.turn && finite(r.price)).map(r=>
              <ReferenceDot key={"signal-"+r.date} x={r.date} y={r.price} stroke="#163e5b" strokeWidth={2}
                r={r.date===view.current?.date?5:3} fill="white" isFront pointerEvents="none"/>)}
            {points.map(p=><ReferenceDot key={"turn-"+p.date} x={p.date} y={p.price} isFront ifOverflow="visible"
              shape={<Marker point={p} select={setSelected} active={current===p} compact={period>20}/>}/>)}
            {view.extra>0&&<Customized key="strategy-lanes" component={<StrategyLanes view={view}/>}/>}
          </ComposedChart>
        </ResponsiveContainer>
      </div> : <p className="py-5 text-sm text-stone-500">{isIndex ? "Thiếu điểm đóng cửa." : "Thiếu giá điều chỉnh."}</p>}
      {view.showArchive ? <p className="wn-fine">Ngày đánh dấu là phiên phát tín hiệu. Giá điều chỉnh theo Vietcap. Các giao dịch mô phỏng không thay đổi sổ thực tế.</p> : <>
      {net&&<p className="wn-fine"><b className="wn-up">▲ Vào</b> khi {metrics[metric].short.toLowerCase()} chuyển từ bán sang mua ròng. <b className="wn-down">▼ Ra</b> khi chuyển ngược lại. Chỉ xét hai phiên liền nhau có số liệu trái dấu. Các điểm này mô tả giao dịch của nhóm đang chọn và không kích hoạt lệnh.</p>}
      <div className="border-t border-stone-200 mt-2 pt-4 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#183e33]">{metric ? metrics[metric].title + " (" + metrics[metric].unit + ")" : "Dòng tiền"}</h4>
        <div role="group" aria-label="Chỉ tiêu biểu đồ cột" className="inline-flex flex-wrap rounded-xl bg-stone-100 p-1">
          {Object.entries(metrics).map(([key, item]) => <button type="button" key={key} disabled={!supported.includes(key)}
            aria-pressed={metric === key} aria-label={item.title} className={switchClass(metric === key)}
            onClick={() => {setChoice(key);setSelected(null)}}>{item.short}</button>)}
        </div>
      </div>
      {metric ? <>
        <div className="mt-2 h-44 sm:h-48">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart {...chart} key={name + period + metric} aria-label={metrics[metric].title}>
              <CartesianGrid key="metric-grid" vertical={false} stroke="#e9e5dd" strokeDasharray="3 4"/>
              <XAxis key="x" {...xAxis}/>
              <YAxis key="y" {...yAxis} tickCount={4} tickFormatter={shortValue}
                domain={([lo, hi]) => lo === 0 && hi === 0 ? [0, 1] : [Math.min(0, lo), Math.max(0, hi)]}/>
              <Tooltip key="tip" cursor={{ fill: "#183e3310" }} filterNull={false} content={hasPrice ? () => null : tip} isAnimationActive={false}/>
              <ReferenceLine key="zero" y={0} stroke="#bcb6aa"/>
              <Bar key="bars" dataKey={metric} maxBarSize={32} isAnimationActive={false}>
                {rows.map(row => <Cell key={row.date} fill={!net ? palette.price : row[metric] < 0 ? palette.down : palette.up}/>)}
              </Bar>
              {rows.filter(row => row[metric] === 0).map(row => <ReferenceDot key={row.date} x={row.date} y={0} r={2.5} fill="#78716c" stroke="none"/>)}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {net && <><span className="text-emerald-700">+ Mua ròng</span><span className="text-rose-700">− Bán ròng</span></>}
          {rows.some(row => row[metric] === 0) && <span className="text-stone-600">● Bằng 0</span>}
          {missing.length > 0 && <span className="text-stone-600">Thiếu {missing.length} phiên · để trống</span>}
        </div>
      </> : <p className="py-5 text-sm text-stone-500">Chưa có dữ liệu giao dịch cho các phiên này.</p>}
      <p className="mt-3 text-xs leading-5 text-stone-500">MA20 và MA50 là trung bình {isIndex ? "điểm đóng cửa" : "giá điều chỉnh"} của 20 và 50 phiên gần nhất. Dấu — cho biết chưa đủ dữ liệu.</p>
      </>}
    </>}
  </section>;
}
