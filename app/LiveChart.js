"use client";

import {useState} from "react";
import {Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import {models} from "./strategyGroups.mjs";

const fmt = (v, digits=0) => Number.isFinite(v) ? v.toLocaleString("vi-VN",{maximumFractionDigits:digits}) : "—";
const clock = (t,seconds=false) => new Date(t+7*3600000).toISOString().slice(11,seconds?19:16);
const money = v => v>=1e9 ? fmt(v/1e9,2)+" tỷ" : v>=1e6 ? fmt(v/1e6,2)+" tr" : fmt(v)+" đ";
const axis = {axisLine:false,tickLine:false,tick:{fill:"#425468",fontSize:11},tickMargin:6};
const priceColor="#153a52", volumeColor="#2476b1";
const sides={
  buy:{label:"Mua chủ động",arrow:"▲",color:"#007548"},
  sell:{label:"Bán chủ động",arrow:"▼",color:"#bf1c39"}
};

function MarkerText({marker}) {
  const {label,arrow,color}=sides[marker.side];
  return <span style={{color}} className="font-semibold">
    {arrow} {label} {fmt(marker.value)} đ · {fmt(100*marker.value/marker.total,1)}% giá trị mẫu phút này
  </span>;
}

function TradeDot({cx,cy,payload,showPrice,points,index,onTarget}) {
  const {marker}=payload;
  if(!marker)return showPrice?<circle cx={cx} cy={cy} r={3} fill={priceColor}/>:null;
  // Stagger nearby triangles vertically while keeping the exact minute on X.
  let nearby=0;
  for(let i=index+1;i<points.length && points[i].x-cx<14;i++){
    if(points[i].payload.marker?.side===marker.side && Math.abs(points[i].y-cy)<12)nearby++;
  }
  const direction=marker.side==="buy"?1:-1;
  return <path transform={`translate(${cx} ${cy-direction*(10+(nearby%2)*13)}) scale(1 ${direction})`}
    onPointerEnter={()=>onTarget(marker.time)} onPointerLeave={()=>onTarget(null)}
    d="M0 -6 L7 5 H-7 Z" fill={sides[marker.side].color} stroke="white" strokeWidth={1.6} strokeLinejoin="round"/>;
}

function MinuteTip({active,payload,target}) {
  const row=target??payload?.[0]?.payload;
  if(!active || !row)return null;
  return <div role="tooltip" className="max-w-[215px] rounded-lg border border-stone-300 bg-white p-2.5 text-xs leading-5 text-stone-800 shadow-sm">
    <b style={{color:priceColor}}>{clock(row.time)}</b>
    <p>Giá {fmt(row.price)} đ</p><p>Khối lượng {fmt(row.volume)}</p>
    {row.marker&&<><MarkerText marker={row.marker}/>
      <p>Đã phân loại {row.marker.classified}/{row.marker.count} bản ghi trong mẫu.</p></>}
  </div>;
}

function EstimateLabel({viewBox,signals}) {
  return <text x={viewBox.x} y={viewBox.y-9} textAnchor="end" fontSize={11} fontWeight={700} fill="#854009">
    Tạm tính{signals.map(({id,side})=>
      <tspan key={id} dx={7} fill={sides[side].color}>{id} {sides[side].arrow}</tspan>)}
  </text>;
}

function MinuteChart({bars,markers,reference,signals}) {
  // A triangle can cover several minute columns on a narrow chart.
  const [targetTime,setTargetTime]=useState(null);
  const byTime=new Map(markers.map(marker=>[marker.time,marker]));
  const rows=bars.map(bar=>({...bar,marker:byTime.get(bar.time)}));
  const target=rows.find(row=>row.marker && row.time===targetTime);
  const prices=bars.map(bar=>bar.price);
  if(reference)prices.push(reference);
  const low=Math.min(...prices),high=Math.max(...prices);
  // Reserve a strip below the price range for volume, with its own hidden scale.
  const span=high-low||Math.max(2,high*.005);
  const base=high===low?low-span/2:low;
  const ticks=[0,.25,.5,.75,1].map(n=>Math.round(base+n*span));
  return <div className="h-52 min-w-0 mt-2">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={rows} accessibilityLayer style={{touchAction:"pan-y"}} margin={{top:signals.length?26:8,right:10,left:0,bottom:0}}
        aria-label="Giá và khối lượng khớp theo phút">
        <CartesianGrid vertical={false} stroke="#d1d9df" strokeDasharray="3 4"/>
        <XAxis {...axis} dataKey="time" scale="band" tickFormatter={t=>clock(t)} minTickGap={24}/>
        <YAxis {...axis} width={57} ticks={[...new Set(ticks)]} tickFormatter={v=>fmt(v)}
          domain={markers.length?[base-.82*span,base+1.32*span]:[base-.54*span,base+1.1*span]}/>
        <YAxis yAxisId="volume" hide domain={[0,max=>Math.max(1,max*4)]}/>
        <Tooltip isAnimationActive={false} cursor={target?false:{stroke:"#8c8a7e",strokeDasharray:"3 3"}} content={<MinuteTip target={target}/>}/>
        <Bar yAxisId="volume" dataKey="volume" fill={volumeColor} maxBarSize={15} isAnimationActive={false}/>
        {!!reference&&<ReferenceLine y={reference} stroke="#995907" strokeDasharray="5 3"/>}
        {signals.length>0&&<ReferenceLine x={bars.at(-1).time} stroke="#9a490b" strokeWidth={2}
          strokeDasharray="3 3" label={<EstimateLabel signals={signals}/>}/>}
        <Line dataKey="price" type="linear" stroke={priceColor} strokeWidth={2.3} dot={<TradeDot showPrice={bars.length<5} onTarget={setTargetTime}/>}
          activeDot={target?false:{r:4}} isAnimationActive={false}/>
      </ComposedChart>
    </ResponsiveContainer>
  </div>;
}

function RecentTrades({tape,late,source}) {
  if(!tape)return <p className="text-stone-600">Chưa có dữ liệu mua bán chủ động.</p>;
  const total=tape.buy+tape.sell+tape.unknown;
  const groups=[
    [sides.buy.label,tape.buy,sides.buy.color],
    [sides.sell.label,tape.sell,sides.sell.color],
    ["Chưa phân loại",tape.unknown,"#737e8a"]
  ];
  return <>
    <h4 className="font-semibold text-sm text-[#183e33]">{tape.count} bản ghi khớp lệnh gần nhất</h4>
    <p className="text-stone-600 mt-1">{clock(tape.start,true)} – {clock(tape.end,true)}
      {source&&<span> · {source==="KBS"?"KBS (dự phòng)":source}</span>}
      {late&&<span className="text-amber-900"> · Dữ liệu trễ</span>}</p>
    {total>0&&<div className="flex overflow-hidden rounded-md h-3 my-3" aria-hidden="true">
      {groups.map(([label,value,color])=><span key={label} style={{width:100*value/total+"%",backgroundColor:color}}/>)}
    </div>}
    <dl>{groups.map(([label,value,color])=><div key={label} className="flex gap-2 items-center py-1.5">
      <dt className="flex gap-1.5 items-center mr-auto"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{backgroundColor:color}}/>{label}</dt>
      <dd className="text-right font-medium">{money(value)}</dd>
      <dd className="text-right text-stone-600 w-12">{total>0?fmt(100*value/total,1)+"%":"—"}</dd>
    </div>)}</dl>
    <p className="mt-2 leading-5 text-stone-700">
      {source==="KBS"&&"KBS có thể gộp nhiều lần khớp trong một bản ghi. "}
      Mẫu gồm tối đa 100 bản ghi gần nhất, có thể chỉ bao phủ một phần của phút. Tỷ lệ tính trên tổng giá trị mẫu, kể cả phần chưa phân loại.</p>
  </>;
}

export default function LiveChart({symbol,data,busy,error,reference,now,active,expectedDate,preview}) {
  if(!data || data.symbol!==symbol)return <p role="status" className="text-sm text-stone-600">
    {busy?"Đang tải biểu đồ "+symbol+"…":error?"Chưa lấy được dữ liệu khớp lệnh. Chọn nút tải lại phía trên để thử lại.":"Chưa có dữ liệu từng phút cho "+symbol+"."}
  </p>;
  const {date,bars,tape,markers=[],chartSource,tradeSource}=data;
  const latest=markers.at(-1);
  const sameDate=date===expectedDate;
  const ref=sameDate&&Number.isFinite(reference)&&reference>0?reference:null;
  const late=t=>active && sameDate && (now-t>120000 || t>now+5000);
  const last=bars.at(-1);
  // Quotes and bars arrive independently. Never move the live estimate to
  // an older minute, or mix it into the tape's completed-minute markers.
  const aligned=last&&!error&&sameDate&&!late(last.time)&&preview?.date===date&&
    preview.symbol===symbol&&Number.isFinite(preview.time)&&preview.time-preview.time%60000===last.time;
  const signals=aligned?models.map(id=>({id,side:preview[id].action}))
    .filter(({side})=>side==="buy"||side==="sell"):[];
  return <section aria-label={"Chi tiết trong phiên "+symbol} className="grid lg:grid-cols-[minmax(0,1fr)_20rem] gap-4 text-xs">
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 className="font-semibold text-sm text-[#183e33]">{symbol} · Biểu đồ 1 phút</h4>
        {chartSource&&<span className="font-medium text-[#153a52]">{chartSource==="KBS"?"KBS (dự phòng)":chartSource}</span>}
        <span className="text-stone-600">{date.split("-").reverse().join("/")}{last&&" · "+clock(last.time)} · Giờ Việt Nam</span>
        {!sameDate&&<span className="text-amber-900">Dữ liệu khác ngày giao dịch đang theo dõi</span>}
        {last&&late(last.time)&&<span className="text-amber-900">Biểu đồ trễ</span>}
        {error&&<span className="text-amber-900">Mất kết nối · Đang xem dữ liệu đã tải</span>}
      </div>
      {last?<><div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3 text-stone-700">
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2" style={{borderColor:priceColor}}/>Giá {fmt(last.price)} đ</span>
        {!!ref&&<span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-[#995907]"/>Tham chiếu {fmt(ref)} đ</span>}
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5" style={{backgroundColor:volumeColor}}/>Khối lượng mỗi phút</span>
      </div>
      <MinuteChart bars={bars} markers={markers} reference={ref} signals={signals}/>
      <div className="leading-5 text-stone-700">
        <p>{latest?<><b>Dấu gần nhất · {clock(latest.time)} · </b><MarkerText marker={latest}/></>:
          tape?"Chưa có phút đã kết thúc đủ điều kiện đánh dấu.":"Thiếu mẫu khớp lệnh để đánh dấu."}</p>
        <p><b style={{color:sides.buy.color}}>▲ Mua chủ động</b> / <b style={{color:sides.sell.color}}>▼ Bán chủ động</b> ≥ 60% giá trị mẫu trong phút đã kết thúc, có ≥ 3 bản ghi đã phân loại. Chạm để xem.</p>
      </div></>:
        <p className="py-8 text-stone-600">Chưa có giá từng phút.</p>}
    </div>
    <div className="border-t pt-4 border-stone-200 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
      <RecentTrades tape={tape} late={tape&&late(tape.end)} source={tradeSource}/>
    </div>
  </section>;
}
