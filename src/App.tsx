import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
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

const handleDialogKeyDown = (event:ReactKeyboardEvent<HTMLElement>, close:()=>void) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'Tab') return

  const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
  ))
  if (!focusable.length) {
    event.preventDefault()
    event.currentTarget.focus()
    return
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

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
  const [moderatorKey, setModeratorKey] = useState('')
  const [moderatorDialogOpen, setModeratorDialogOpen] = useState(false)
  const [moderatorError, setModeratorError] = useState('')
  const [moderatorBusy, setModeratorBusy] = useState(false)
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
  const [apiError, setApiError] = useState('')
  const [toastMessage, setToastMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [checkingAnswers, setCheckingAnswers] = useState(false)
  const [verificationNotice, setVerificationNotice] = useState('')
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const [uploadedImage, setUploadedImage] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const mainContentRef = useRef<HTMLElement>(null)
  const reportDialogRef = useRef<HTMLFormElement>(null)
  const moderatorDialogRef = useRef<HTMLFormElement>(null)
  const reportTriggerRef = useRef<HTMLButtonElement>(null)
  const moderatorTriggerRef = useRef<HTMLButtonElement>(null)
  const reportPreviousFocus = useRef<HTMLElement | null>(null)
  const moderatorPreviousFocus = useRef<HTMLElement | null>(null)
  const initialViewMounted = useRef(false)

  useEffect(() => {
    let active = true
    fetch('/api/state')
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load Findly data.')
        return response.json() as Promise<Store>
      })
      .then((data) => { if (active) setStore(data) })
      .catch(() => { if (active) setApiError('Findly could not load reports. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (reportOpen) {
      reportDialogRef.current?.querySelector<HTMLElement>('input:not([type="hidden"])')?.focus()
    } else {
      reportPreviousFocus.current?.focus()
      reportPreviousFocus.current = null
    }
  }, [reportOpen])
  useEffect(() => {
    if (moderatorDialogOpen) {
      moderatorDialogRef.current?.querySelector<HTMLElement>('input')?.focus()
    } else {
      moderatorPreviousFocus.current?.focus()
      moderatorPreviousFocus.current = null
    }
  }, [moderatorDialogOpen])
  useEffect(() => {
    if (!initialViewMounted.current) {
      initialViewMounted.current = true
      return
    }
    mainContentRef.current?.querySelector<HTMLElement>('h1')?.focus()
  }, [view])
  const refresh = async () => {
    const headers = role === 'moderator' ? {Authorization:`Bearer ${moderatorKey}`} : undefined
    const response = await fetch('/api/state', {headers})
    if (!response.ok) throw new Error('Could not refresh Findly data.')
    setStore(await response.json() as Store)
  }
  const apiErrorMessage = (error:unknown, fallback:string) =>
    error instanceof Error ? error.message : fallback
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
    if (submitting) return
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
    if (!payload.title.trim() || !payload.description.trim() || !payload.zone.trim()) {
      setFormError('Please complete all required fields.')
      return
    }
    setSubmitting(true)
    setFormError('')
    try {
      const response = await fetch('/api/reports', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload) })
      const result = await response.json() as {error?:string}
      if (!response.ok) {
        setFormError(result.error || 'Could not publish this report.')
        return
      }
      await refresh()
      setReportOpen(false)
      setToastMessage('Your report was published.')
    } catch (error) {
      setFormError(apiErrorMessage(error, 'Could not publish this report.'))
    } finally {
      setSubmitting(false)
    }
  }

  const updateMatch = async (status:'pending'|'verification'|'rejected') => {
    if (!selected) return
    try {
      const response = await fetch(`/api/matches/${selected.id}/status`, {
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:`Bearer ${moderatorKey}`},
        body:JSON.stringify({status})
      })
      const result = await response.json() as {error?:string}
      if (!response.ok) throw new Error(result.error || 'Could not update this match.')
      await refresh()
      setToastMessage('Match review status updated.')
    } catch (error) {
      setApiError(apiErrorMessage(error, 'Could not update this match.'))
    }
  }

  const submitAnswers = async () => {
    if (!selected) return
    setCheckingAnswers(true)
    try {
      const response = await fetch(`/api/matches/${selected.id}/answer`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({answers:Object.fromEntries(selected.questions.map((question)=>[question.id,answers[question.id] || '']))}) })
      const result = await response.json() as {status?:string;verificationScore?:number;error?:string}
      if (!response.ok) { setVerificationNotice(result.error || 'Could not evaluate answers.'); return }
      setVerificationNotice(result.status === 'verified'
        ? 'Ownership confirmed. Pickup details are now available.'
        : result.status === 'needs_review'
          ? `Answers received (${result.verificationScore}%). A moderator review is needed before pickup.`
          : 'The answers did not match. Pickup remains unavailable.')
      await refresh()
    } catch (error) {
      setVerificationNotice(apiErrorMessage(error, 'Could not evaluate answers.'))
    } finally {
      setCheckingAnswers(false)
    }
  }

  const markRecovered = async () => {
    if (!selected) return
    try {
      const response = await fetch(`/api/matches/${selected.id}/recover`, {
        method:'POST', headers:{Authorization:`Bearer ${moderatorKey}`}
      })
      const result = await response.json() as {error?:string}
      if (!response.ok) throw new Error(result.error || 'Could not record this handover.')
      setRecoveryNotice('Handover recorded. Both reports are now marked recovered.')
      await refresh()
    } catch (error) {
      setRecoveryNotice(apiErrorMessage(error, 'Could not record this handover.'))
    }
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
  const openReport = () => {
    reportPreviousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setUploadedImage(null)
    setFormError('')
    setReportOpen(true)
  }
  const closeReport = () => setReportOpen(false)
  const closeModeratorDialog = () => {
    setModeratorDialogOpen(false)
    setModeratorKey('')
    setModeratorError('')
  }
  const requestModeratorAccess = async (event:React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setModeratorBusy(true)
    setModeratorError('')
    try {
      const response = await fetch('/api/moderator/session', {
        method:'POST',
        headers:{Authorization:`Bearer ${moderatorKey}`}
      })
      const result = response.status === 204 ? {} : await response.json() as {error?:string}
      if (!response.ok) {
        setModeratorError(result.error || 'Moderator authorization failed.')
        return
      }
      const stateResponse = await fetch('/api/state', {headers:{Authorization:`Bearer ${moderatorKey}`}})
      if (!stateResponse.ok) throw new Error('Moderator access was verified, but audit data could not be loaded.')
      setStore(await stateResponse.json() as Store)
      setRole('moderator')
      setModeratorDialogOpen(false)
      setView('moderator')
    } catch (error) {
      setModeratorError(apiErrorMessage(error, 'Moderator authorization failed.'))
    } finally {
      setModeratorBusy(false)
    }
  }
  const toggleRole = () => {
    if (role === 'moderator') {
      setRole('member')
      setModeratorKey('')
      setView('dashboard')
      return
    }
    moderatorPreviousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setModeratorError('')
    setModeratorDialogOpen(true)
  }
  const selectMatch = (id:string) => { setSelectedMatch(id); setAnswers({}); setVerificationNotice(''); setRecoveryNotice('') }

  const navItems = [
    { id:'dashboard' as const, label:'Overview', icon:LayoutDashboard },
    { id:'reports' as const, label:'Community reports', icon:PackageSearch },
    { id:'matches' as const, label:'Match inbox', icon:ShieldCheck },
  ]

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className={`sidebar ${mobileNav ? 'open' : ''}`} aria-label="Workspace sidebar">
        <div className="brand"><div className="brand-mark"><PackageSearch size={20} aria-hidden="true" focusable="false"/></div><span>Findly</span></div>
        <button className="mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation" aria-controls="primary-navigation"><X size={18} aria-hidden="true" focusable="false"/></button>
        <nav id="primary-navigation" className="main-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            <button key={item.id} className={view === item.id ? 'active' : ''} aria-current={view === item.id ? 'page' : undefined} onClick={() => { setView(item.id); setMobileNav(false) }}>
              <item.icon size={18} aria-hidden="true" focusable="false"/><span>{item.label}</span>
              {item.id === 'matches' && <b>{store.matches.filter((m) => m.status !== 'rejected').length}</b>}
            </button>
          ))}
          {role === 'moderator' && <button className={view === 'moderator' ? 'active' : ''} aria-current={view === 'moderator' ? 'page' : undefined} onClick={() => { setView('moderator'); setMobileNav(false) }}><UsersRound size={18} aria-hidden="true" focusable="false"/><span>Moderator console</span></button>}
        </nav>
        <div className="sidebar-bottom">
          <button ref={moderatorTriggerRef} className="role-switch" onClick={toggleRole} aria-haspopup={role === 'member' ? 'dialog' : undefined}>
            <span className="avatar">MC</span><span><strong>Maya Chen</strong><small>{role === 'member' ? 'Community member' : 'Moderator'}</small></span><ChevronRight size={16} aria-hidden="true" focusable="false"/>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileNav(true)} aria-label="Open navigation" aria-expanded={mobileNav} aria-controls="primary-navigation"><Menu size={20} aria-hidden="true" focusable="false"/></button>
          <nav className="crumb" aria-label="Breadcrumb"><ol><li>Campus</li><li aria-current="page">{view === 'dashboard' ? 'Overview' : view === 'moderator' ? 'Moderator console' : view === 'matches' ? 'Match inbox' : 'Community reports'}</li></ol></nav>
          <div className="top-actions">
            <button className="icon-button" onClick={() => setNoticeOpen(!noticeOpen)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={noticeOpen} aria-controls="notification-panel"><Bell size={18} aria-hidden="true" focusable="false"/>{unread > 0 && <i aria-hidden="true">{unread}</i>}</button>
            {noticeOpen && <section className="notice-panel" id="notification-panel" aria-label="Notifications" aria-live="polite"><div className="notice-head"><strong>Notifications</strong>{role === 'moderator' && <button onClick={async () => {
              try {
                const response = await fetch('/api/notifications/read', {method:'POST',headers:{Authorization:`Bearer ${moderatorKey}`}})
                if (!response.ok) throw new Error('Could not mark notifications as read.')
                await refresh()
              } catch (error) {
                setApiError(apiErrorMessage(error, 'Could not mark notifications as read.'))
              }
            }}>Mark all read</button>}</div>{store.notifications.slice(0,4).map((n) => <article className={`notice ${n.unread?'unread':''}`} key={n.id}><b>{n.title}</b><p>{n.body}</p><small>{timeAgo(n.at)}</small></article>)}</section>}
            <button ref={reportTriggerRef} className="primary" onClick={openReport}><Plus size={17} aria-hidden="true" focusable="false"/><span>Report an item</span></button>
          </div>
        </header>

        <main id="main-content" className="main-content" ref={mainContentRef} tabIndex={-1} aria-busy={loading}>
          {apiError && <p className="form-error global-error" role="alert" aria-live="assertive">{apiError}</p>}
          {toastMessage && <p className="global-toast" role="status" aria-live="polite">{toastMessage}</p>}
          {loading && <p className="loading-message" role="status" aria-live="polite">Loading reports…</p>}
        {view === 'dashboard' && (
          <div className="page">
            <section className="welcome"><div><p className="eyebrow">Thursday, December 10</p><h1 tabIndex={-1}>Good afternoon, Maya</h1></div><div className="quick-actions"><button onClick={openReport}><span className="quick-icon lost"><Search size={18} aria-hidden="true" focusable="false"/></span><span><b>I lost something</b><small>Start a lost report</small></span><ChevronRight size={16} aria-hidden="true" focusable="false"/></button><button onClick={openReport}><span className="quick-icon found"><PackageSearch size={18} aria-hidden="true" focusable="false"/></span><span><b>I found something</b><small>Hand it to campus desk</small></span><ChevronRight size={16} aria-hidden="true" focusable="false"/></button></div></section>

            <section className="summary-row">
              <article><div className="summary-icon amber"><AlertCircle size={18} aria-hidden="true" focusable="false"/></div><div><small>Open matches</small><strong>{store.matches.filter((m) => m.status === 'pending'||m.status==='verification'||m.status==='needs_review').length}</strong></div><span>1 needs attention</span></article>
              <article><div className="summary-icon sage"><PackageSearch size={18} aria-hidden="true" focusable="false"/></div><div><small>Community reports</small><strong>{store.reports.length}</strong></div><span>Today: 3</span></article>
              <article><div className="summary-icon blue"><ShieldCheck size={18} aria-hidden="true" focusable="false"/></div><div><small>Recovered this week</small><strong>18</strong></div><span>+4 from last week</span></article>
            </section>

            <div className="dashboard-grid">
              <section className="feed-panel">
                <div className="section-head"><div><p className="eyebrow">Live community</p><h2>Newest reports</h2></div><button className="text-button" onClick={() => setView('reports')}>View all <ChevronRight size={14} aria-hidden="true" focusable="false"/></button></div>
                <div className="filters">
                  <label className="searchbox" htmlFor="dashboard-search"><span className="sr-only">Search reports</span><Search size={16} aria-hidden="true" focusable="false"/><input id="dashboard-search" value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search reports"/></label>
                  <label className="filter-label" htmlFor="dashboard-kind"><span className="sr-only">Filter by report type</span><select id="dashboard-kind" value={kindFilter} onChange={(e)=>setKindFilter(e.target.value as typeof kindFilter)}><option value="all">All reports</option><option value="lost">Lost</option><option value="found">Found</option></select></label>
                  <label className="filter-label" htmlFor="dashboard-category"><span className="sr-only">Filter by category</span><select id="dashboard-category" value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)}><option>All categories</option><option>Laptop</option><option>Textbook</option><option>ID card</option><option>Earbuds</option><option>Wallet</option><option>Backpack</option><option>Keys</option></select></label>
                  <label className="filter-label" htmlFor="dashboard-zone"><span className="sr-only">Filter by zone</span><select id="dashboard-zone" value={zoneFilter} onChange={(e)=>setZoneFilter(e.target.value)}><option>All zones</option>{zones.map((zone)=><option key={zone}>{zone}</option>)}</select></label>
                  <label className="filter-label" htmlFor="dashboard-date"><span className="sr-only">Filter by date</span><input id="dashboard-date" type="date" value={dateFilter} onChange={(e)=>setDateFilter(e.target.value)}/></label>
                </div>
                <div className="report-list">
                  <h3 className="sr-only">Filtered reports</h3>
                  {filteredReports.length === 0 && <p className="empty-state" role="status">No reports match these filters.</p>}
                  {filteredReports.slice(0,5).map((report) => { const Icon=categoryIcon(report.category); return <button className="report-row" key={report.id} onClick={() => { if(report.kind==='lost'){ const m=store.matches.find(x=>x.lostId===report.id); if(m) selectMatch(m.id)} setView('matches') }}>
                    <span className={`item-art ${report.kind}`} style={{background:report.photoTone}}><Icon size={22} aria-hidden="true" focusable="false"/></span>
                    <span className="report-main"><span className={`kind ${report.kind}`}>{report.kind}</span><strong>{report.title}</strong><small><MapPin size={12} aria-hidden="true" focusable="false"/>{report.zone} · {timeAgo(report.createdAt || `${report.date}T${report.time}:00`)}</small></span>
                    {report.status==='matched' && <span className="match-pill"><CircleCheck size={12} aria-hidden="true" focusable="false"/>Matched</span>}
                    <ChevronRight className="row-chevron" size={16} aria-hidden="true" focusable="false"/>
                  </button> })}
                </div>
              </section>

              <section className="match-panel">
                <div className="section-head"><div><p className="eyebrow">Agent activity</p><h2>Ranked matches</h2></div><button className="icon-button" aria-label="Match display options"><SlidersHorizontal size={16} aria-hidden="true" focusable="false"/></button></div>
                <div className="match-list">{store.matches.filter((m)=>m.status!=='rejected').slice(0,3).map((match) => { const l=store.reports.find(r=>r.id===match.lostId); const f=store.reports.find(r=>r.id===match.foundId); return <button key={match.id} className={`match-card ${selectedMatch===match.id?'selected':''}`} onClick={()=>{selectMatch(match.id);setView('matches')}}><span className="score-ring" style={{'--score':`${match.score*3.6}deg`} as React.CSSProperties}><b>{match.score}</b></span>                <span className="match-copy"><strong>{l?.title || 'Community report'}</strong><small>Possible found report · {f?.category}</small><span className={`status ${match.status}`}>{match.status==='verification'?'Ownership check':match.status.replace('_',' ')}</span></span><ChevronRight size={16} aria-hidden="true" focusable="false"/></button> })}</div>
                <button className="inbox-link" onClick={()=>setView('matches')}>Open match inbox <ChevronRight size={14} aria-hidden="true" focusable="false"/></button>
              </section>
            </div>
          </div>
        )}

        {view === 'matches' && selected && lost && found && (
          <div className="page match-page">
            <div className="detail-head"><div><p className="eyebrow">Match {selected.id}</p><h1 tabIndex={-1}>Ownership review</h1></div><div className="confidence"><span>Match confidence</span><strong>{selected.score}%</strong></div></div>
            <div className="detail-grid">
              <section className="report-detail">
                <h2 className="sr-only">Match details</h2>
                <div className="detail-tabs"><button className="active">Match details</button><button>Activity</button></div>
                <div className="pair-card"><article><span className="report-label lost">Lost report</span><h3>{lost.title}</h3><p>{lost.description}</p><dl><div><dt>Location</dt><dd>{lost.zone}</dd></div><div><dt>Reported</dt><dd>{lost.date} · {lost.time}</dd></div></dl></article><article><span className="report-label found">Found report</span><h3>{found.title}</h3><p>{found.description}</p><dl><div><dt>Location</dt><dd>{found.zone}</dd></div><div><dt>Reported</dt><dd>{found.date} · {found.time}</dd></div></dl></article></div>
                <div className="rationale"><h3>Why this match ranks {selected.score}%</h3>{selected.rationale.map((reason)=><p key={reason}><CircleCheck size={15} aria-hidden="true" focusable="false"/>{reason}</p>)}</div>
              </section>
              <aside className="verification">
                <h2 className="sr-only">Ownership verification</h2>
                <div className="timeline" aria-label="Match progress"><span className="done">1<small>Reported</small></span><i aria-hidden="true"/><span className="done">2<small>Matched</small></span><i aria-hidden="true"/><span className={selected.status==='verified'?'done':'current'}>3<small>Verify</small></span><i aria-hidden="true"/><span className={selected.recoveryStatus==='recovered'?'done':selected.status==='verified'?'current':''}>4<small>{selected.recoveryStatus==='recovered'?'Recovered':'Pickup'}</small></span></div>
                <div className="verification-card">
                  <div className="privacy-lock"><ShieldCheck size={18} aria-hidden="true" focusable="false"/><span><strong>Private verification boundary</strong><small>Exact custody location and owner details stay hidden until verified.</small></span></div>
                  <h3>Answer ownership questions</h3>
                  {selected.questions.map((question,index)=><label className="question" htmlFor={`answer-${question.id}`} key={question.id}><span>{index+1}. {question.prompt}</span><input id={`answer-${question.id}`} value={answers[question.id] || ''} onChange={(e)=>setAnswers({...answers,[question.id]:e.target.value})} placeholder="Enter your answer" required aria-required="true" aria-describedby={verificationNotice ? 'verification-result' : undefined}/></label>)}
                  {verificationNotice && <p className="verification-result" id="verification-result" role="status" aria-live="polite">{verificationNotice}</p>}
                  {selected.status==='needs_review' && <p className="verification-result" role="status" aria-live="polite">A moderator must review this match before collection.</p>}
                  <button className="primary full" onClick={submitAnswers} disabled={checkingAnswers||selected.status==='verified'||selected.status==='rejected'||(selected.verificationAttempts||0)>=3} aria-busy={checkingAnswers}><ClipboardCheck size={17} aria-hidden="true" focusable="false"/>{checkingAnswers?'Checking answers…':selected.status==='verified'?'Ownership verified':selected.status==='rejected'?'Check not passed':'Submit answers'}</button>
                  {selected.status==='verified' && <div className="pickup"><CircleCheck size={18} aria-hidden="true" focusable="false"/><span><strong>{selected.recoveryStatus==='recovered'?'Handover recorded':'Verified — pickup unlocked'}</strong><small>{selected.recoveryStatus==='recovered'?'Both related reports are marked recovered.':selected.pickupInstructions || 'Contact the campus desk to arrange collection.'}</small></span></div>}
                </div>
              </aside>
            </div>
          </div>
        )}

        {view==='moderator' && (
          <div className="page">
            <div className="detail-head"><div><p className="eyebrow">Desk operations</p><h1 tabIndex={-1}>Moderator console</h1></div><button className="secondary"><Filter size={16} aria-hidden="true" focusable="false"/>Review filters</button></div>
            <div className="moderator-grid"><section className="queue"><div className="section-head"><div><p className="eyebrow">Needs review</p><h2>Ambiguous matches</h2></div><span className="count-badge">{store.matches.filter(m=>m.status==='pending'||m.status==='verification'||m.status==='needs_review').length}</span></div>{store.matches.filter(m=>m.status!=='rejected').map(match=><button key={match.id} className={`queue-row ${selectedMatch===match.id?'active':''}`} onClick={()=>selectMatch(match.id)}><span className="score-ring small" style={{'--score':`${match.score*3.6}deg`} as React.CSSProperties}><b>{match.score}</b></span><span><strong>{store.reports.find(r=>r.id===match.lostId)?.title}</strong><small>{match.status.replace('_',' ')} · {match.id}</small></span><ChevronRight size={16} aria-hidden="true" focusable="false"/></button>)}</section><section className="audit"><div className="section-head"><div><p className="eyebrow">Live trail</p><h2>Agent audit</h2></div></div>{store.audit.slice(0,6).map((item)=><div className="audit-row" key={item.id}><span className="audit-dot"/><div><strong>{item.action}</strong><p>{item.detail}</p><small>{item.actor} · {timeAgo(item.at)}</small></div></div>)}</section></div>
            {selected && <div className="resolve-bar"><div><ShieldCheck size={18} aria-hidden="true" focusable="false"/><span><strong>Resolve {selected.id}</strong><small>Verification: {selected.status} · handover: {selected.recoveryStatus==='recovered'?'recovered':'not recorded'}</small>{recoveryNotice&&<small className="recovery-notice">{recoveryNotice}</small>}</span></div><div><button className="danger" onClick={()=>updateMatch('rejected')} disabled={selected.status==='verified'||selected.status==='rejected'}>Reject</button><button className="secondary" onClick={()=>updateMatch('verification')} disabled={selected.status==='verified'||selected.status==='rejected'||selected.status==='verification'}>Request check</button>{selected.status==='verified'&&<button className="primary" onClick={markRecovered} disabled={selected.recoveryStatus==='recovered'}>{selected.recoveryStatus==='recovered'?'Handover recorded':'Mark claimed / recovered'}</button>}</div></div>}
          </div>
        )}

        {view==='reports' && (
          <div className="page">
            <div className="detail-head"><div><p className="eyebrow">Community activity</p><h1 tabIndex={-1}>All reports</h1></div><button className="primary" onClick={openReport}><Plus size={17} aria-hidden="true" focusable="false"/>New report</button></div>
            <div className="filters full-filter">
              <label className="searchbox" htmlFor="reports-search"><span className="sr-only">Search reports</span><Search size={16} aria-hidden="true" focusable="false"/><input id="reports-search" value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="Search title, location, or details"/></label>
              <label className="filter-label" htmlFor="reports-kind"><span className="sr-only">Filter by report type</span><select id="reports-kind" value={kindFilter} onChange={(e)=>setKindFilter(e.target.value as typeof kindFilter)}><option value="all">All reports</option><option value="lost">Lost</option><option value="found">Found</option></select></label>
              <label className="filter-label" htmlFor="reports-category"><span className="sr-only">Filter by category</span><select id="reports-category" value={categoryFilter} onChange={(e)=>setCategoryFilter(e.target.value)}><option>All categories</option><option>Laptop</option><option>Textbook</option><option>ID card</option><option>Earbuds</option><option>Wallet</option><option>Backpack</option><option>Keys</option></select></label>
              <label className="filter-label" htmlFor="reports-zone"><span className="sr-only">Filter by zone</span><select id="reports-zone" value={zoneFilter} onChange={(e)=>setZoneFilter(e.target.value)}><option>All zones</option>{zones.map((zone)=><option key={zone}>{zone}</option>)}</select></label>
              <label className="filter-label" htmlFor="reports-date"><span className="sr-only">Filter by date</span><input id="reports-date" type="date" value={dateFilter} onChange={(e)=>setDateFilter(e.target.value)}/></label>
            </div>
            <section className="full-report-list" aria-labelledby="all-reports-list"><h2 className="sr-only" id="all-reports-list">Community reports</h2>{filteredReports.length === 0 && <p className="empty-state" role="status">No reports match these filters.</p>}{filteredReports.map((report)=>{const Icon=categoryIcon(report.category);return <article key={report.id}><span className="item-art" style={{background:report.photoTone}}><Icon size={24} aria-hidden="true" focusable="false"/></span><div><span className={`kind ${report.kind}`}>{report.kind}</span><h3>{report.title}</h3><p>{report.description}</p><small><MapPin size={12} aria-hidden="true" focusable="false"/>{report.zone} · {report.date}</small></div><button className="icon-button" aria-label={`View matches for ${report.title}`} onClick={()=>setView('matches')}><ChevronRight size={17} aria-hidden="true" focusable="false"/></button></article>})}</section>
          </div>
        )}
        </main>
        <footer className="site-footer">Findly · Campus lost and found</footer>
      </div>

      {reportOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeReport() }}>
          <form
            ref={reportDialogRef}
            className="report-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-dialog-title"
            aria-busy={submitting}
            onKeyDown={(event) => handleDialogKeyDown(event, closeReport)}
            onSubmit={submitReport}
          >
            <div className="modal-head">
              <div><p className="eyebrow">Create a report</p><h2 id="report-dialog-title">Tell us what happened</h2></div>
              <button type="button" className="icon-button" onClick={closeReport} aria-label="Close report dialog"><X size={18} aria-hidden="true" focusable="false"/></button>
            </div>
            <fieldset className="kind-toggle">
              <legend className="sr-only">Report type</legend>
              <label htmlFor="report-kind-lost"><input id="report-kind-lost" type="radio" name="kind" value="lost" defaultChecked required aria-required="true"/><span><Search size={16} aria-hidden="true" focusable="false"/>I lost an item</span></label>
              <label htmlFor="report-kind-found"><input id="report-kind-found" type="radio" name="kind" value="found"/><span><PackageSearch size={16} aria-hidden="true" focusable="false"/>I found an item</span></label>
            </fieldset>
            <div className="form-grid">
              <label htmlFor="report-title"><span>Item title <span aria-hidden="true">*</span></span><input id="report-title" name="title" placeholder="e.g. Silver 13-inch laptop" maxLength={160} required aria-required="true" aria-invalid={Boolean(formError)} aria-describedby={formError ? 'report-form-error' : undefined}/></label>
              <label htmlFor="report-category"><span>Category <span aria-hidden="true">*</span></span><select id="report-category" name="category" required aria-required="true" aria-invalid={Boolean(formError)} aria-describedby={formError ? 'report-form-error' : undefined}><option>Laptop</option><option>Textbook</option><option>ID card</option><option>Earbuds</option><option>Wallet</option><option>Backpack</option><option>Keys</option></select></label>
              <label className="wide" htmlFor="report-description"><span>Description <span aria-hidden="true">*</span></span><textarea id="report-description" name="description" rows={3} placeholder="Color, brand, size, and visible details" maxLength={1200} required aria-required="true" aria-invalid={Boolean(formError)} aria-describedby={formError ? 'report-form-error' : undefined}/></label>
              <label htmlFor="report-zone"><span>Zone / location <span aria-hidden="true">*</span></span><input id="report-zone" name="zone" placeholder="Science Library" maxLength={120} required aria-required="true" aria-invalid={Boolean(formError)} aria-describedby={formError ? 'report-form-error' : undefined}/></label>
              <label htmlFor="report-name"><span>Reporter name</span><input id="report-name" name="name" defaultValue="Maya Chen" maxLength={120}/></label>
              <label htmlFor="report-date"><span>Date</span><input id="report-date" name="date" type="date" defaultValue="2026-12-10"/></label>
              <label htmlFor="report-time"><span>Time</span><input id="report-time" name="time" type="time" defaultValue="15:30"/></label>
            </div>
            <div className={`image-drop ${isDragging ? 'dragging' : ''} ${uploadedImage ? 'has-image' : ''}`} onDragOver={(event) => { event.preventDefault(); setIsDragging(true) }} onDragLeave={() => setIsDragging(false)} onDrop={(event) => { event.preventDefault(); setIsDragging(false); acceptImage(event.dataTransfer.files[0]) }}>
              <input id="report-image" className="visually-hidden image-input" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="report-image-help" onChange={(event) => acceptImage(event.target.files?.[0])}/>
              <label className="image-drop-label" htmlFor="report-image">
                {uploadedImage ? <><img src={uploadedImage} alt="Preview of the selected item photo"/><span>Image ready to upload</span></> : <><PackageSearch size={18} aria-hidden="true"/><b>Drop an item photo here</b></>}
                <small id="report-image-help">Choose a JPEG, PNG, or WebP image up to 2 MB. Optional.</small>
              </label>
              {uploadedImage && <button type="button" className="remove-image" onClick={() => setUploadedImage(null)}>Remove image</button>}
            </div>
            <details className="private-fields">
              <summary><ShieldCheck size={16} aria-hidden="true"/>Add private ownership details <small>Hidden until verification</small></summary>
              <div className="form-grid">
                <label htmlFor="report-serial"><span>Serial / account number</span><input id="report-serial" name="serial" placeholder="Partial serial preferred" maxLength={300}/></label>
                <label htmlFor="report-hidden-mark"><span>Hidden identifying mark</span><input id="report-hidden-mark" name="hiddenMark" placeholder="Sticker, damage, engraving" maxLength={300}/></label>
                <label htmlFor="report-port-side"><span>Charging port side (if relevant)</span><input id="report-port-side" name="chargingPortSide" placeholder="Left or right side" maxLength={300}/></label>
                <label className="wide" htmlFor="report-contact-preference"><span>Preferred contact method (private)</span><select id="report-contact-preference" name="contactPreference"><option value="in_app">In-app updates only</option><option value="phone_after_verification">Phone, after verification</option><option value="email_after_verification">Email, after verification</option></select></label>
                <label htmlFor="report-phone"><span>Phone (private)</span><input id="report-phone" name="phone" type="tel" placeholder="Used only if selected" maxLength={32}/></label>
                <label htmlFor="report-email"><span>Email (private)</span><input id="report-email" name="email" type="email" placeholder="Used only if selected" maxLength={254}/></label>
                <label className="wide" htmlFor="report-custody"><span>Custody / drop-off location</span><input id="report-custody" name="custodyLocation" placeholder="Shown only after verification" maxLength={300}/></label>
              </div>
              <small className="private-hint">Contact preference and details stay private in API responses. Found reports need one private ownership detail.</small>
            </details>
            {formError && <p className="form-error" id="report-form-error" role="alert" aria-live="assertive">{formError}</p>}
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={closeReport}>Cancel</button>
              <button type="submit" className="primary" disabled={submitting} aria-busy={submitting}>{submitting ? 'Publishing…' : 'Publish report'}</button>
            </div>
          </form>
        </div>
      )}

      {moderatorDialogOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModeratorDialog() }}>
          <form
            ref={moderatorDialogRef}
            className="report-modal moderator-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="moderator-dialog-title"
            onKeyDown={(event) => handleDialogKeyDown(event, closeModeratorDialog)}
            onSubmit={requestModeratorAccess}
          >
            <div className="modal-head">
              <div><p className="eyebrow">Restricted access</p><h2 id="moderator-dialog-title">Moderator sign in</h2></div>
              <button type="button" className="icon-button" onClick={closeModeratorDialog} aria-label="Close moderator sign-in"><X size={18} aria-hidden="true" focusable="false"/></button>
            </div>
            <label htmlFor="moderator-key"><span>Moderator access key</span><input id="moderator-key" type="password" autoComplete="current-password" value={moderatorKey} onChange={(event) => setModeratorKey(event.target.value)} required aria-required="true" aria-invalid={Boolean(moderatorError)} aria-describedby={moderatorError ? 'moderator-error' : 'moderator-help'}/></label>
            <small id="moderator-help" className="private-hint">The key is held only in this page session and sent to the server for authorization.</small>
            {moderatorError && <p className="form-error" id="moderator-error" role="alert" aria-live="assertive">{moderatorError}</p>}
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={closeModeratorDialog}>Cancel</button>
              <button type="submit" className="primary" disabled={moderatorBusy} aria-busy={moderatorBusy}>{moderatorBusy ? 'Checking…' : 'Continue'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default App
