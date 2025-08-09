import React, { useEffect, useMemo, useState } from 'react'
import demo from './demo100.json'

const DATA='bcz_data_v1'
const PROG='bcz_prog_v1'
const BOX_INTERVALS = [0, 1, 2, 4, 7, 12] // days

function useLocal(key, initial){
  const [v,setV]=useState(()=>{try{const s=localStorage.getItem(key);return s?JSON.parse(s):initial}catch{return initial}})
  useEffect(()=>{try{localStorage.setItem(key, JSON.stringify(v))}catch{}},[key,v])
  return [v,setV]
}
function hash(s){ let h=0; for(let i=0;i<s.length;i++){ h=(h*31 + s.charCodeAt(i))|0 } return h>>>0 }
function pickIllus(word){ const i=(hash(word)%8)+1; return `assets/illus{i}.svg`.replace('{i}', i) }
function inDays(d){ const t=new Date(); t.setDate(t.getDate()+d); return t.toISOString() }
function schedule(box, q){
  let b=box||0
  if(q===2) b=Math.min(BOX_INTERVALS.length-1,b+1)
  else if(q===1) b=Math.max(1, Math.min(b,2))
  else b=0
  const days=BOX_INTERVALS[b]
  return { box:b, next: inDays(days) }
}
function speak(text){
  if(!text) return
  const u=new SpeechSynthesisUtterance(text)
  const voices=window.speechSynthesis?.getVoices?.()||[]
  const us=voices.filter(v=> v.lang && v.lang.toLowerCase().startsWith('en-us'))
  u.voice = us[0] || voices.find(v=> v.lang?.toLowerCase().startsWith('en')) || null
  u.lang = u.voice?.lang || 'en-US'; u.rate=0.97; u.pitch=1.0
  window.speechSynthesis.cancel(); window.speechSynthesis.speak(u)
}
function parseCSV(text){
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim().length>0)
  if(lines.length===0) return []
  const headers=lines[0].split(',').map(h=>h.trim().toLowerCase())
  const idx=(k)=> headers.indexOf(k)
  const iEn=idx('en'), iIpa=idx('ipa'), iCn=idx('cn'), iEgEn=idx('eg_en'), iEgCn=idx('eg_cn')
  const out=[]
  for(let i=1;i<lines.length;i++){
    const cols=splitCSVLine(lines[i])
    out.push({ en:cols[iEn]||'', ipa:cols[iIpa]||'', cn:cols[iCn]||'', eg_en:cols[iEgEn]||'', eg_cn:cols[iEgCn]||'' })
  }
  return out
}
function splitCSVLine(line){
  const res=[]; let cur=''; let inside=false
  for(let i=0;i<line.length;i++){
    const ch=line[i]
    if(ch==='"'){ inside=!inside; continue }
    if(ch===',' && !inside){ res.push(cur); cur=''; continue }
    cur+=ch
  }
  res.push(cur)
  return res.map(s=>s.trim())
}

export default function App(){
  const [dataset,setDataset]=useLocal(DATA, demo)
  const [prog,setProg]=useLocal(PROG, {}) // { [en]: {box,next,seen,known} }
  const [showCn,setShowCn]=useState(false)
  const [tab,setTab]=useState('home') // home | study | stats

  useEffect(()=>{
    if('serviceWorker' in navigator){
      window.addEventListener('load', ()=> navigator.serviceWorker.register('./sw.js').catch(()=>{}))
    }
  },[])

  const now=new Date()
  const due = useMemo(()=> dataset.filter(it=>{
    const p=prog[it.en]; if(!p || !p.next) return true; return new Date(p.next) <= now
  }), [dataset, prog])
  const learned = useMemo(()=> Object.values(prog).filter(p=>p.known).length, [prog])
  const [idx,setIdx]=useState(0)
  const current = due.length? due[idx % due.length] : null

  function answer(q){
    if(!current) return
    const p=prog[current.en]||{}
    const sch=schedule(p.box||0,q)
    setProg(s=> ({...s, [current.en]: {...p, ...sch, seen:(p.seen||0)+1, known: q===2? true : (q===0? false : (p.known||false)) }}))
    setShowCn(false); setIdx(i=>i+1)
  }

  function exportCSV(){
    const headers=['en','ipa','cn','eg_en','eg_cn']
    const rows=dataset.map(x=> headers.map(h => (x[h]||'').replaceAll('"','""')))
    const csv=[headers.join(','), ...rows.map(r => r.map(c => /[,"\n]/.test(c)? `"${c}"`: c).join(','))].join('\n')
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'})
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='wordcards-export.csv'; a.click(); URL.revokeObjectURL(url)
  }
  function onImport(e){
    const f=e.target.files?.[0]; if(!f) return
    const reader=new FileReader()
    reader.onload=()=>{
      try{
        const text=String(reader.result||'')
        let arr=[]
        if(f.name.endsWith('.json')) arr=JSON.parse(text); else arr=parseCSV(text)
        const clean=arr.map(x=>({en:(x.en||'').trim(), ipa:(x.ipa||'').trim(), cn:(x.cn||'').trim(), eg_en:(x.eg_en||'').trim(), eg_cn:(x.eg_cn||'').trim()})).filter(x=>x.en)
        if(clean.length){ setDataset(clean); setProg({}); setIdx(0); alert('导入成功：'+clean.length+' 条') } else { alert('没有读到有效数据（需要列 en,ipa,cn,eg_en,eg_cn）') }
      }catch(err){ alert('导入失败：'+err.message) }
      e.target.value=''
    }
    reader.readAsText(f,'utf-8')
  }

  const total=dataset.length, dueCount=due.length
  const done=Math.min(total, total - dueCount)
  const rate= total? Math.round(done*100/total): 0

  return (
    <div className="wrap">
      <header>
        <h1>Word Cards — Trainer</h1>
        <div className="row">
          <button onClick={()=>setTab('home')}>首页</button>
          <button className="primary" onClick={()=>setTab('study')}>开始背</button>
          <button onClick={()=>setTab('stats')}>统计</button>
          <input type="file" accept=".csv,.json" onChange={onImport} title="导入 CSV/JSON：en,ipa,cn,eg_en,eg_cn" />
          <button onClick={exportCSV}>导出</button>
        </div>
      </header>

      {tab==='home' && (
        <div className="card">
          <div className="row" style={{justifyContent:'space-between'}}>
            <div>单词总数：<b>{total}</b>；已掌握：<b>{learned}</b>；今日待复习：<b>{dueCount}</b></div>
          </div>
          <div className="progress" style={{marginTop:12}}><div className="bar" style={{width: rate+'%'}}></div></div>
          <div className="muted" style={{marginTop:8}}>小贴士：点击“开始背”进入卡片练习；导入你自己的大词库更带劲。</div>
        </div>
      )}

      {tab==='study' && (
        <div className="card bigcard">
          {!current && <div className="muted">今天没有到期要背的词了 🎉</div>}
          {current && (
            <>
              <div>
                <div className="word">{current.en}</div>
                <div className="ipa">{current.ipa||''}</div>
                <div className="cn" style={{display: showCn? 'block':'none'}}>{current.cn}</div>
                <div className="eg" style={{opacity: showCn? 1:.9}}>{current.eg_en}</div>
                <div className="egcn" style={{display: showCn? 'block':'none'}}>{current.eg_cn}</div>
                <div className="row" style={{marginTop:12}}>
                  <button onClick={()=>speak(current.en)}>🔊 单词发音</button>
                  <button onClick={()=>speak(current.eg_en)}>🔊 例句朗读</button>
                  <button onClick={()=>setShowCn(s=>!s)}>{showCn? '隐藏中文':'显示中文'}</button>
                </div>
                <div className="row" style={{marginTop:12}}>
                  <button className="bad" onClick={()=>answer(0)}>不认识</button>
                  <button className="warn" onClick={()=>answer(1)}>模糊</button>
                  <button className="primary" onClick={()=>answer(2)}>认识</button>
                </div>
              </div>
              <div className="illus">
                <img src={pickIllus(current.en)} alt="illustration" style={{width:'100%', height:'100%', objectFit:'cover'}} />
              </div>
            </>
          )}
        </div>
      )}

      {tab==='stats' && (
        <div className="card">
          <div>总词数：{total}；已掌握：{learned}；到期：{dueCount}</div>
          <div className="muted" style={{marginTop:8}}>更多统计（每日任务、连续学习天数等）可后续添加。</div>
        </div>
      )}

      <footer>添加到主屏体验更好 · 数据保存在你的浏览器本地</footer>
    </div>
  )
}
