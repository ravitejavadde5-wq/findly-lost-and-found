import { useEffect, useMemo, useState } from 'react'
import {
  Bell, ChevronRight, ClipboardCheck, Filter, LayoutDashboard,
  MapPin, Menu, PackageSearch, Plus, Search, ShieldCheck, SlidersHorizontal,
  UsersRound, X, Laptop, KeyRound, BookOpen, CreditCard, Headphones,
  WalletCards, Backpack, CircleCheck, AlertCircle
} from 'lucide-react'
import { filterReports } from './reportFilters'
import './App.css'

type Report = {
  id:string; kind:'lost'|'found'; title:string; category:string; description:string;
  zone:string; date:string; time:string; status:'open'|'matched'|'recovered'; ownerName:string;
  ownerInitials:string; photoTone:string; imageUrls:string[]; createdAt:string; privateDetails:{serial?:string;hiddenMark?:string;phone?:string;email?:string;contactPreference?:'in_app'|'phone_after_verification'|'email_after_verification';custodyLocation?:string}
}
type Match = { id:string; lostId:string; foundId:string; score:number; status:'pending'|'verification'|'needs_review'|'verified'|'rejected'; rationale:string[]; questions:{id:string;prompt:string}[]; createdAt:string; verificationScore?:number; verificationDecision?:'verified'|'needs_review'|'rejected'; verificationAttempts?:number; recoveryStatus?:'pending'|'recovered'; recoveredAt?:string; pickupInstructions?:string }
type Audit = { id:string; entityId:string; action:string; actor:string; detail:string; at:string }
type Notice = { id:string; title:string; body:string; unread:boolean; at:string }
type Store = { reports:Report[]; matches:Match[]; audit:Audit[]; notifications:Notice[] }

const categoryIcon = (category:string) => {
  const key = category.toLowerCase()
  if (key.includes('laptop')) return Laptop
  if (key.includes('key')) return KeyRound
  if (key.includes('text')) return BookOpen
  if (key.includes('id')) return CreditCard
  if (key.includes('ear')) return Headphones
  if (key.includes('wallet')) return WalletCards
  if (key.includes('back')) return Backpack
  return PackageSearch
}

const timeAgo = (date:string) => {
  const diff = Date.now() - new Date(date).getTime()
  const minutes = Math.max(1, Math.round(diff / 60000))
  if (minutes < 60) return `${minutes}m ago`
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`
  return `${Math.round(minutes / 1440)}d ago`
}

function App() {
  const [store, setStore] = useState<Store>({ reports:[], matches:[], audit:[], notifications:[] })
  const [view, setView] = useState<'dashboard'|'matches'|'moderator'|'reports'>('dashboard')
  const [role, setRole] = useState<'member'|'moderator'>('member')
  const [mobileNav, setMobileNav] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [selectedMatch, setSelectedMatch] = useState<string>('MT-8821')
  const [search, setSearch] = useState('')
  const [kindFilter, setKindFilter] = useState<'all'|'lost'|'found'>('all')
  const [categoryFilter, setCategoryFilter] = useState('All categories')
  const [zoneFilter, setZoneFilter] = useState('All zones')
  const [dateFilter, setDateFilter] = useState('')
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [answers, setAnswers] = useState<Record<string,string>>({})
  const [formError, setFormError] = useState('')
  const [verificationNotice, setVerificationNotice] = useState('')
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const [uploadedImage, setUploadedImage] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  useEffect(() => {
    fetch('/api/state').then((r) => r.json()).then(setStore).catch(() => undefined)
  }, [])
  const refresh = () => fetch('/api/state').then((r) => r.json()).then(setStore)
  const selected = store.matches.find((match) => match.id === selectedMatch)
  const lost = selected ? store.reports.find((report) => report.id === selected.lostId) : undefined
  const found = selected ? store.reports.find((report) => report.id === selected.foundId) : undefined
  const unread = store.notifications.filter((notice) => notice.unread).length
  const zones = useMemo(() => [...new Set(store.reports.map((report) => report.zone))].sort(), [store.reports])

  const filteredReports = useMemo(() => filterReports(store.reports, {
    kind:kindFilter, category:categoryFilter, zone:zoneFilter, date:dateFilter, search
  }), [store.reports, kindFilter, categoryFilter, zoneFilter, dateFilter, search])

  const submitReport = async (event:React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const kind = data.get('kind') as 'lost'|'found'
    const payload = {
      kind, title:String(data.get('title')), category:String(data.get('category')),
      description:String(data.get('description')), zone:String(data.get('zone')),
      date:String(data.get('date')), time:String(data.get('time')),
      ownerName:String(data.get('name')),
      imageUrls:uploadedImage ? [uploadedImage] : [],
      privateDetails:{ serial:String(data.get('serial') || ''), hiddenMark:String(data.get('hiddenMark') || ''), chargingPortSide:String(data.get('chargingPortSide') || ''), phone:String(data.get('phone') || ''), email:String(data.get('email') || ''), contactPreference:String(data.get('contactPreference') || 'in_app'), custodyLocation:String(data.get('custodyLocation') || '') }
    }
    if (!payload.title || !payload.description || !payload.zone) { setFormError('Please complete all required fields.'); return }
    const response = await fetch('/api/reports', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) })
    if (!response.ok) { const result = await response.json(); setFormError(result.error || 'Could not publish this report.'); return }
    setFormError('')
    setReportOpen(false)
    await refresh()
  }

  const updateMatch = async (status:'pending'|'verification'|'rejected') => {
    if (!selected) return
    await fetch(`/api/matches/${selected.id}/status`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({status}) })
    await refresh()
  }

  const submitAnswers = async () => {
    if (!selected) return
    const response = await fetch(`/api/matches/${selected.id}/answer`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({answers:Object.fromEntries(selected.questions.map((question)=>[question.id,answers[question.id] || '']))}) })
    const result = await response.json() as {status?:string;verificationScore?:number;error?:string}
    if (!response.ok) { setVerificationNotice(result.error || 'Could not evaluate answers.'); return }
    setVerificationNotice(result.status === 'verified'
      ? 'Ownership confirmed. Pickup details are now available.'
      : result.status === 'needs_review'
        ? `Answers received (${result.verificationScore}%). A moderator review is needed before pickup.`
        : 'The answers did not match. Pickup remains unavailable.')
    await refresh()
  }

  const markRecovered = async () => {
    if (!selected) return
    const response = await fetch(`/api/matches/${selected.id}/recover`, { method:'POST' })
    const result = await response.json() as {error?:string}
    if (!response.ok) { setRecoveryNotice(result.error || 'Could not record this handover.'); return }
    setRecoveryNotice('Handover recorded. Both reports are now marked recovered.')
    await refresh()
  }

  const acceptImage = (file?:File) => {
    if (!file) return
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { setFormError('Choose a JPEG, PNG, or WebP image.'); return }
    if (file.size > 2 * 1024 * 1024) { setFormError('Image must be 2 MB or smaller.'); return }
    const reader = new FileReader()
    reader.onload = () => { setUploadedImage(String(reader.result)); setFormError('') }
    reader.onerror = () => setFormError('Could not read the selected image.')
    reader.readAsDataURL(file)
  }
  const openReport = () => { setUploadedImage(null); setFormError(''); setReportOpen(true) }
  const selectMatch = (id:string) => { setSelectedMatch(id); setAnswers({}); setVerificationNotice(''); setRecoveryNotice('') }

  const navItems = [
    { id:'dashboard' as const, label:'Overview', icon:LayoutDashboard },
    { id:'reports' as const, label:'Community reports', icon:PackageSearch },
    { id:'matches' as const, label:'Match inbox', icon:ShieldCheck },
  ]

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
        <div className="brand"><div className="brand-mark"><PackageSearch size={20}/></div><span>Findly</span></div>
        <button className="mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18}/></button>
        <nav className="main-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => { setView(item.id); setMobileNav(false) }}>
              <item.icon size={18}/><span>{item.label}</span>
              {item.id === 'matches' && <b>{store.matches.filter((m) => m.status !== 'rejected').length}</b>}
            </button>
          ))}
          {role === 'moderator' && <button className={view === 'moderator' ? 'active' : ''} onClick={() => { setView('moderator'); setMobileNav(false) }}><UsersRound size={18}/><span>Moderator console</span></button>}
        </nav>
        <div className="sidebar-bottom">
          <button className="role-switch" onClick={() => setRole(role === 'member' ? 'moderator' : 'member')}>
            <span className="avatar">MC</span><span><strong>Maya Chen</strong><small>{role === 'member' ? 'Community member' : 'Moderator'}</small></span><ChevronRight size={16}/>
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20}/></button>
          <div className="crumb"><span>Campus</span><ChevronRight size={14}/><strong>{view === 'dashboard' ? 'Overview' : view === 'moderator' ? 'Moderator console' : view === 'matches' ? 'Match inbox' : 'Community reports'}</strong></div>
          <div className="top-actions">
            <button className="icon-button" onClick={() => setNoticeOpen(!noticeOpen)} aria-label="Notifications"><Bell size={18}/>{unread > 0 && <i>{unread}</i>}</button>
            {noticeOpen && <div className="notice-panel"><div className="notice-head"><strong>Notifications</strong><button onClick={async () => { await fetch('/api/notifications/read',{method:'POST'}); await refresh() }}>Mark all read</button></div>{store.notifications.slice(0,4).map((n) => <div className={`notice ${n.unread?'unread':''}`} key={n.id}><b>{n.title}</b><p>{n.body}</p><small>{timeAgo(n.at)}</small></div>)}</div>}
            <button className="primary" onClick={openReport}><Plus size={17}/>Report an item</button>
          </div>
        </header>

        {view === 'dashboard' && (
          <div className="page">
            <section className="welcome"><div><p className="eyebrow">Thursday, December 10</p><h1>Good afternoon, Maya</h1></div><div className="quick-actions"><button onClick={openReport}><span className="quick-icon lost"><Search size={18}/></span><span><b>I lost something</b><small>Start a lost report</small></span><ChevronRight size={16}/></button><button onClick={openReport}><span className="quick-icon found"><PackageSearch size={18}/></span><span><b>I found something</b><small>Hand it to campus desk</small></span><ChevronRight size={16}/></button></div></section>

            <section className="summary-row">
              <article><div className="summary-icon amber"><AlertCircle size={18}/></div><div><small>Open matches</small><strong>{store.matches.filter((m) => m.status === 'pending'||m.status==='verification'||m.status==='needs_review').length}</strong></div><span>1 needs attention</span></article>
              <article><div className="summary-icon sage"><PackageSearch size={18}/></div><div><small>Community reports</small><strong>{store.reports.length}</strong></div><span>Today: 3</span></article>
              <article><div className="summary-icon blue"><ShieldCheck size={18}/></div><div><small>Recovered this week</small><strong>18</strong></div><span>+4 from last week</span></article>
            </section>

            <div className="dashboard-grid">
              <section className="feed-panel">
                <div className="section-head"><div><p className="eyebrow">Live community</p><h2>Newest reports</h2></div><button className="text-button" onClick={() => setView('reports')}>View all <ChevronRight size={14}/></button></div>
                <div className="filters"><label className="searchbox"><Search size={16}/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search reports"/></label><select aria-label="Filter by report type" value={kindFilter} onChange={(e)=>setKindFilter(e.target.value as typeof kindFilter)}><option value="all">All reports</option><option value="lost">Lost</option><option value="found">Found</option></select><select aria-label="Filter by category" value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)}><option>All categories</option><option>Laptop</option><option>Textbook</option><option>ID card</option><option>Earbuds</option><option>Wallet</option><option>Backpack</option><option>Keys</option></select><select aria-label="Filter by zone" value={zoneFilter} onChange={(e)=>setZoneFilter(e.target.value)}><option>All zones</option>{zones.map((zone)=><option key={zone}>{zone}</option>)}</select><input aria-label="Filter by date" type="date" value={dateFilter} onChange={(e)=>setDateFilter(e.target.value)}/></div>
                <div className="report-list">
                  {filteredReports.slice(0,5).map((report) => { const Icon=categoryIcon(report.category); return <button className="report-row" key={report.id} onClick={() => { if(report.kind==='lost'){ const m=store.matches.find(x=>x.lostId===report.id); if(m) selectMatch(m.id)} setView('matches') }}>
                    <span className={`item-art ${report.kind}`} style={{background:report.photoTone}}><Icon size={22}/></span>
                    <span className="report-main"><span className={`kind ${report.kind}`}>{report.kind}</span><strong>{report.title}</strong><small><MapPin size={12}/>{report.zone} · {timeAgo(report.createdAt || `${report.date}T${report.time}:00`)}</small></span>
                    {report.status==='matched' && <span className="match-pill"><CircleCheck size={12}/>Matched</span>}
                    <ChevronRight className="row-chevron" size={16}/>
                  </button> })}
                </div>
              </section>

              <section className="match-panel">
                <div className="section-head"><div><p className="eyebrow">Agent activity</p><h2>Ranked matches</h2></div><button className="icon-button"><SlidersHorizontal size={16}/></button></div>
                <div className="match-list">{store.matches.filter((m)=>m.status!=='rejected').slice(0,3).map((match) => { const l=store.reports.find(r=>r.id===match.lostId); const f=store.reports.find(r=>r.id===match.foundId); return <button key={match.id} className={`match-card ${selectedMatch===match.id?'selected':''}`} onClick={()=>{selectMatch(match.id);setView('matches')}}><span className="score-ring" style={{'--score':`${match.score*3.6}deg`} as React.CSSProperties}><b>{match.score}</b></span>                <span className="match-copy"><strong>{l?.title || 'Community report'}</strong><small>Possible found report · {f?.category}</small><span className={`status ${match.status}`}>{match.status==='verification'?'Ownership check':match.status.replace('_',' ')}</span></span><ChevronRight size={16}/></button> })}</div>
                <button className="inbox-link" onClick={()=>setView('matches')}>Open match inbox <ChevronRight size={14}/></button>
              </section>
            </div>
          </div>
        )}

        {view === 'matches' && selected && lost && found && (
          <div className="page match-page">
            <div className="detail-head"><div><p className="eyebrow">Match {selected.id}</p><h1>Ownership review</h1></div><div className="confidence"><span>Match confidence</span><strong>{selected.score}%</strong></div></div>
            <div className="detail-grid">
              <section className="report-detail">
                <div className="detail-tabs"><button className="active">Match details</button><button>Activity</button></div>
                <div className="pair-card"><article><span className="report-label lost">Lost report</span><h3>{lost.title}</h3><p>{lost.description}</p><dl><div><dt>Location</dt><dd>{lost.zone}</dd></div><div><dt>Reported</dt><dd>{lost.date} · {lost.time}</dd></div></dl></article><article><span className="report-label found">Found report</span><h3>{found.title}</h3><p>{found.description}</p><dl><div><dt>Location</dt><dd>{found.zone}</dd></div><div><dt>Reported</dt><dd>{found.date} · {found.time}</dd></div></dl></article></div>
                <div className="rationale"><h3>Why this match ranks {selected.score}%</h3>{selected.rationale.map((reason)=><p key={reason}><CircleCheck size={15}/>{reason}</p>)}</div>
              </section>
              <aside className="verification">
                <div className="timeline"><span className="done">1<small>Reported</small></span><i/><span className="done">2<small>Matched</small></span><i/><span className={selected.status==='verified'?'done':'current'}>3<small>Verify</small></span><i/><span className={selected.recoveryStatus==='recovered'?'done':selected.status==='verified'?'current':''}>4<small>{selected.recoveryStatus==='recovered'?'Recovered':'Pickup'}</small></span></div>
                <div className="verification-card">
                  <div className="privacy-lock"><ShieldCheck size={18}/><span><strong>Private verification boundary</strong><small>Exact custody location and owner details stay hidden until verified.</small></span></div>
                  <h3>Answer ownership questions</h3>
                  {selected.questions.map((question,index)=><label className="question" key={question.id}><span>{index+1}. {question.prompt}</span><input value={answers[question.id] || ''} onChange={(e)=>setAnswers({...answers,[question.id]:e.target.value})} placeholder="Enter your answer"/></label>)}
                  {verificationNotice && <p className="verification-result">{verificationNotice}</p>}
                  {selected.status==='needs_review' && <p className="verification-result">A moderator must review this match before collection.</p>}
                  <button className="primary full" onClick={submitAnswers} disabled={selected.status==='verified'||selected.status==='rejected'||(selected.verificationAttempts||0)>=3}><ClipboardCheck size={17}/>{selected.status==='verified'?'Ownership verified':selected.status==='rejected'?'Check not passed':'Submit answers'}</button>
                  {selected.status==='verified' && <div className="pickup"><CircleCheck size={18}/><span><strong>{selected.recoveryStatus==='recovered'?'Handover recorded':'Verified — pickup unlocked'}</strong><small>{selected.recoveryStatus==='recovered'?'Both related reports are marked recovered.':selected.pickupInstructions || 'Contact the campus desk to arrange collection.'}</small></span></div>}
                </div>
              </aside>
            </div>
          </div>
        )}

        {view==='moderator' && (
          <div className="page">
            <div className="detail-head"><div><p className="eyebrow">Desk operations</p><h1>Moderator console</h1></div><button className="secondary"><Filter size={16}/>Review filters</button></div>
            <div className="moderator-grid"><section className="queue"><div className="section-head"><div><p className="eyebrow">Needs review</p><h2>Ambiguous matches</h2></div><span className="count-badge">{store.matches.filter(m=>m.status==='pending'||m.status==='verification'||m.status==='needs_review').length}</span></div>{store.matches.filter(m=>m.status!=='rejected').map(match=><button key={match.id} className={`queue-row ${selectedMatch===match.id?'active':''}`} onClick={()=>selectMatch(match.id)}><span className="score-ring small" style={{'--score':`${match.score*3.6}deg`} as React.CSSProperties}><b>{match.score}</b></span><span><strong>{store.reports.find(r=>r.id===match.lostId)?.title}</strong><small>{match.status.replace('_',' ')} · {match.id}</small></span><ChevronRight size={16}/></button>)}</section><section className="audit"><div className="section-head"><div><p className="eyebrow">Live trail</p><h2>Agent audit</h2></div></div>{store.audit.slice(0,6).map((item)=><div className="audit-row" key={item.id}><span className="audit-dot"/><div><strong>{item.action}</strong><p>{item.detail}</p><small>{item.actor} · {timeAgo(item.at)}</small></div></div>)}</section></div>
            {selected && <div className="resolve-bar"><div><ShieldCheck size={18}/><span><strong>Resolve {selected.id}</strong><small>Verification: {selected.status} · handover: {selected.recoveryStatus==='recovered'?'recovered':'not recorded'}</small>{recoveryNotice&&<small className="recovery-notice">{recoveryNotice}</small>}</span></div><div><button className="danger" onClick={()=>updateMatch('rejected')} disabled={selected.status==='verified'||selected.status==='rejected'}>Reject</button><button className="secondary" onClick={()=>updateMatch('verification')} disabled={selected.status==='verified'||selected.status==='rejected'||selected.status==='verification'}>Request check</button>{selected.status==='verified'&&<button className="primary" onClick={markRecovered} disabled={selected.recoveryStatus==='recovered'}>{selected.recoveryStatus==='recovered'?'Handover recorded':'Mark claimed / recovered'}</button>}</div></div>}
          </div>
        )}

        {view==='reports' && (
          <div className="page">
            <div className="detail-head"><div><p className="eyebrow">Community activity</p><h1>All reports</h1></div><button className="primary" onClick={openReport}><Plus size={17}/>New report</button></div>
            <div className="filters full-filter">
              <label className="searchbox"><Search size={16}/><input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search title, location, or details"/></label>
              <select aria-label="Filter by report type" value={kindFilter} onChange={(e)=>setKindFilter(e.target.value as typeof kindFilter)}><option value="all">All reports</option><option value="lost">Lost</option><option value="found">Found</option></select>
              <select aria-label="Filter by category" value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)}><option>All categories</option><option>Laptop</option><option>Textbook</option><option>ID card</option><option>Earbuds</option><option>Wallet</option><option>Backpack</option><option>Keys</option></select>
              <select aria-label="Filter by zone" value={zoneFilter} onChange={(e)=>setZoneFilter(e.target.value)}><option>All zones</option>{zones.map((zone)=><option key={zone}>{zone}</option>)}</select>
              <input aria-label="Filter by date" type="date" value={dateFilter} onChange={(e)=>setDateFilter(e.target.value)}/>
            </div>
            <div className="full-report-list">{filteredReports.map((report)=>{const Icon=categoryIcon(report.category);return <article key={report.id}><span className="item-art" style={{background:report.photoTone}}><Icon size={24}/></span><div><span className={`kind ${report.kind}`}>{report.kind}</span><h3>{report.title}</h3><p>{report.description}</p><small><MapPin size={12}/>{report.zone} · {report.date}</small></div><button className="icon-button" onClick={()=>setView('matches')}><ChevronRight size={17}/></button></article>})}</div>
          </div>
        )}
      </main>

      {reportOpen && <div className="modal-backdrop" onMouseDown={(e)=>{if(e.target===e.currentTarget)setReportOpen(false)}}><form className="report-modal" onSubmit={submitReport}><div className="modal-head"><div><p className="eyebrow">Create a report</p><h2>Tell us what happened</h2></div><button type="button" className="icon-button" onClick={()=>setReportOpen(false)}><X size={18}/></button></div><div className="kind-toggle"><label><input type="radio" name="kind" value="lost" defaultChecked/><span><Search size={16}/>I lost an item</span></label><label><input type="radio" name="kind" value="found"/><span><PackageSearch size={16}/>I found an item</span></label></div><div className="form-grid"><label><span>Item title *</span><input name="title" placeholder="e.g. Silver 13-inch laptop"/></label><label><span>Category *</span><select name="category"><option>Laptop</option><option>Textbook</option><option>ID card</option><option>Earbuds</option><option>Wallet</option><option>Backpack</option><option>Keys</option></select></label><label className="wide"><span>Description *</span><textarea name="description" rows={3} placeholder="Color, brand, size, and visible details"/></label><label><span>Zone / location *</span><input name="zone" placeholder="Science Library"/></label><label><span>Reporter name</span><input name="name" defaultValue="Maya Chen"/></label><label><span>Date</span><input name="date" type="date" defaultValue="2026-12-10"/></label><label><span>Time</span><input name="time" type="time" defaultValue="15:30"/></label></div><div className={`image-drop ${isDragging?'dragging':''} ${uploadedImage?'has-image':''}`} onDragOver={(event)=>{event.preventDefault();setIsDragging(true)}} onDragLeave={()=>setIsDragging(false)} onDrop={(event)=>{event.preventDefault();setIsDragging(false);acceptImage(event.dataTransfer.files[0])}}><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event)=>acceptImage(event.target.files?.[0])}/>{uploadedImage ? <><img src={uploadedImage} alt="Selected item preview"/><span>Image ready · <button type="button" onClick={()=>setUploadedImage(null)}>Remove</button></span></> : <span><PackageSearch size={18}/><b>Drop an item photo here</b><small>or choose a file · JPEG, PNG, WebP · up to 2 MB</small></span>}</div><details className="private-fields"><summary><ShieldCheck size={16}/>Add private ownership details <small>Hidden until verification</small></summary><div className="form-grid"><label><span>Serial / account number</span><input name="serial" placeholder="Partial serial preferred"/></label><label><span>Hidden identifying mark</span><input name="hiddenMark" placeholder="Sticker, damage, engraving"/></label><label><span>Charging port side (if relevant)</span><input name="chargingPortSide" placeholder="Left or right side"/></label><label className="wide"><span>Preferred contact method (private)</span><select name="contactPreference"><option value="in_app">In-app updates only</option><option value="phone_after_verification">Phone, after verification</option><option value="email_after_verification">Email, after verification</option></select></label><label><span>Phone (private)</span><input name="phone" type="tel" placeholder="Used only if selected"/></label><label><span>Email (private)</span><input name="email" type="email" placeholder="Used only if selected"/></label><label className="wide"><span>Custody / drop-off location</span><input name="custodyLocation" placeholder="Shown only after verification"/></label></div><small className="private-hint">Contact preference and details stay private in API responses. Phone/email follow-up is used only after verification. Found reports need one private ownership detail.</small></details>{formError&&<p className="form-error">{formError}</p>}<div className="modal-actions"><button type="button" className="secondary" onClick={()=>setReportOpen(false)}>Cancel</button><button type="submit" className="primary">Publish report</button></div></form></div>}
    </div>
  )
}

export default App
