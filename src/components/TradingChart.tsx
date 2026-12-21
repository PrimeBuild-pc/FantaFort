"use client";

import { PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from '@/context/LocaleContext';

export type ChartRange = '1D' | '1W' | '1M' | 'ALL';
export type TradingPoint = { at: string; price: number };

type Props = {
  points: TradingPoint[];
  range: ChartRange;
  onRangeChange: (range: ChartRange) => void;
  locale: string;
  loading?: boolean;
};

// The canvas is measured instead of using a fixed 800×300 viewBox stretched by
// preserveAspectRatio="none": on a phone that squeeze rendered the axis labels
// at roughly 4px wide and distorted every glyph.
const FALLBACK_WIDTH = 800, FALLBACK_HEIGHT = 300, RIGHT = 16, TOP = 18, BOTTOM = 34;

export default function TradingChart({ points, range, onRangeChange, locale, loading }: Props) {
  const { t } = useLocale();
  const [mode, setMode] = useState<'area'|'line'>('area');
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: FALLBACK_WIDTH, height: FALLBACK_HEIGHT });
  const ranges: { id: ChartRange; label: string }[] = [
    { id: '1D', label: t('chartRangeDay') },
    { id: '1W', label: t('chartRangeWeek') },
    { id: '1M', label: t('chartRangeMonth') },
    { id: 'ALL', label: t('chartRangeAll') },
  ];
  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const measure = () => {
      const width = Math.max(240, Math.round(node.clientWidth)), height = Math.max(180, Math.round(node.clientHeight));
      setSize(current => current.width === width && current.height === height ? current : { width, height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure); }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  // Narrow viewports cannot spare 58px of gutter for the price axis.
  const left = width < 520 ? 46 : 58;
  const [hovered, setHovered] = useState<number>();
  const chart = useMemo(() => {
    const rows = [...points].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
    const prices = rows.map(point=>point.price);
    const rawMin = prices.length ? Math.min(...prices) : 0, rawMax = prices.length ? Math.max(...prices) : 1;
    const padding = Math.max(25, (rawMax-rawMin)*.12);
    const min = Math.max(0, rawMin-padding), max = rawMax+padding;
    const start = Date.parse(rows[0]?.at || new Date(0).toISOString());
    const end = Math.max(start+1, Date.parse(rows.at(-1)?.at || new Date(1).toISOString()));
    const xy = rows.map(point=>({
      ...point,
      x:rows.length===1?width-RIGHT:left+(Date.parse(point.at)-start)/(end-start)*(width-left-RIGHT),
      y:TOP+(max-point.price)/(max-min)*(height-TOP-BOTTOM),
    }));
    const line = xy.length===1?`${left},${xy[0].y} ${width-RIGHT},${xy[0].y}`:xy.map(point=>`${point.x},${point.y}`).join(' ');
    const area = `${left},${height-BOTTOM} ${line} ${width-RIGHT},${height-BOTTOM}`;
    return {rows:xy,min,max,start,end,line,area};
  },[points,width,height,left]);
  const first = chart.rows[0]?.price || 0, current = chart.rows.at(-1)?.price || 0;
  const change = current-first, percent = first ? change/first*100 : 0;
  const high = chart.rows.length ? Math.max(...chart.rows.map(point=>point.price)) : 0, low = chart.rows.length ? Math.min(...chart.rows.map(point=>point.price)) : 0;
  const number = (value:number)=>new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(value);
  const date = (value:number)=>new Intl.DateTimeFormat(locale,range==='1D'?{hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'short',year:range==='ALL'?'2-digit':undefined}).format(value);
  const move = (event:PointerEvent<SVGSVGElement>) => {
    if(!chart.rows.length)return;
    const box=event.currentTarget.getBoundingClientRect();
    const x=(event.clientX-box.left)/box.width*width;
    let nearest=0;
    chart.rows.forEach((point,index)=>{if(Math.abs(point.x-x)<Math.abs(chart.rows[nearest].x-x))nearest=index;});
    setHovered(nearest);
  };
  const active = hovered == null ? chart.rows.at(-1) : chart.rows[hovered];
  const ticks=[0,.25,.5,.75,1];

  return <section className="advanced-chart">
    <header><div><small>{t('chartPrice')}</small><strong>{number(active?.price||0)} C</strong><span className={change>=0?'positive':'negative'}>{change>=0?'+':''}{number(change)} · {percent>=0?'+':''}{percent.toFixed(2)}%</span></div><div className="chart-controls"><div>{ranges.map(item=><button className={range===item.id?'active':''} onClick={()=>onRangeChange(item.id)} key={item.id}>{item.label}</button>)}</div><div><button className={mode==='area'?'active':''} onClick={()=>setMode('area')}>{t('chartArea')}</button><button className={mode==='line'?'active':''} onClick={()=>setMode('line')}>{t('chartLine')}</button></div></div></header>
    <div className="chart-summary"><span>{t('chartOpen')} <b>{number(first)} C</b></span><span>{t('chartHigh')} <b>{number(high)} C</b></span><span>{t('chartLow')} <b>{number(low)} C</b></span><span>{t('chartLast')} <b>{number(current)} C</b></span></div>
    <div className="chart-canvas" ref={canvasRef}>{loading?<div className="chart-loading">{t('chartLoading')}</div>:<svg viewBox={`0 0 ${width} ${height}`} onPointerMove={move} onPointerLeave={()=>setHovered(undefined)} role="img" aria-label={t('chartPrice')}>
      <defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#62e7ff" stopOpacity=".38"/><stop offset="1" stopColor="#62e7ff" stopOpacity="0"/></linearGradient></defs>
      {ticks.map(tick=>{const y=TOP+tick*(height-TOP-BOTTOM);const value=chart.max-tick*(chart.max-chart.min);return <g key={tick}><line className="chart-gridline" x1={left} x2={width-RIGHT} y1={y} y2={y}/><text className="chart-axis" x={left-8} y={y+4} textAnchor="end">{number(value)}</text></g>})}
      {mode==='area'&&<polygon className="chart-area" points={chart.area}/>}<polyline className="chart-line" points={chart.line}/>
      {[chart.start,(chart.start+chart.end)/2,chart.end].map((value,index)=><text className="chart-axis" key={index} x={[left,(left+width-RIGHT)/2,width-RIGHT][index]} y={height-8} textAnchor={(['start','middle','end'] as const)[index]}>{date(value)}</text>)}
      {active&&<g><line className="chart-crosshair" x1={active.x} x2={active.x} y1={TOP} y2={height-BOTTOM}/><circle className="chart-dot" cx={active.x} cy={active.y} r="5"/></g>}
    </svg>}{active&&hovered!=null&&<div className="chart-tooltip" style={{left:`${active.x/width*100}%`,top:`${active.y/height*100}%`}}><b>{number(active.price)} C</b><span>{new Date(active.at).toLocaleString(locale)}</span></div>}</div>
    <p className="chart-caption">{t('chartCaption')}</p>
  </section>;
}
