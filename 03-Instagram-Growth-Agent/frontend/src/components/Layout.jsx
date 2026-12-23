import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowUpRight, Bell, Crosshair, LogOut, Menu, Settings, TriangleAlert, User } from 'lucide-react';
import { api } from '../api';
import { NAV } from '../nav';
import { useApp } from '../store';
import BrandMark from './BrandMark';

export default function Layout() {
  const { email, logout, mediaId, appName, connection } = useApp();
  const [open, setOpen] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const loc = useLocation();

  useEffect(() => {
    let alive = true;
    api.overview().then((d) => {
      if (alive) setNewCount((d?.new_posts || []).length);
    }).catch(() => {});
    return () => { alive = false; };
  }, [loc.pathname]);

  const current = loc.pathname.startsWith('/account')
    ? { label: 'Account' }
    : NAV.find((n) => (n.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.to)));

  const handleLabel = connection?.username ? `@${connection.username}` : email;

  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="brand brand-centered">
          <div className="brand-mark"><BrandMark width={42} height={38} /></div>
          <div>
            <b>{appName}</b>
            <small>Instagram Intelligence</small>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((n, i) => (
            <span key={n.to} style={{ display: 'contents' }}>
              {(i === 3 || i === 13) && <div className="sep" />}
              <NavLink to={n.to} end={n.to === '/'}><n.icon size={18} /> {n.label}</NavLink>
            </span>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-glow-card">
            <span className="side-ig-badge">IG</span>
            <div>
              <em>Grow Smarter.<br />Grow Bigger.</em>
            </div>
            <ArrowUpRight size={16} className="side-arrow" />
          </div>
          {mediaId && <Link to="/selected" className="sel"><Crosshair size={14} /> Post {mediaId}</Link>}
          <div className="who">{handleLabel}{connection?.username && <><br />{email}</>}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <NavLink to="/account" className="btn sm glass" style={{ flex: 1 }}><Settings size={14} /> Account</NavLink>
            <button className="btn sm glass" onClick={logout} title="Log out"><LogOut size={14} /></button>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="topbar-desk">
          <div className="topbar-left">
            <button className="topbar-menu" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={19} /></button>
            <div className="ig-chip">
              <span className="ig-chip-dot">IG</span>
              <span>Instagram</span>
              {connection?.username && <small>@{connection.username}</small>}
            </div>
            <span className="topbar-crumb">{current?.label || 'Dashboard'}</span>
          </div>
          <div className="topbar-right">
            {mediaId && (
              <Link to="/selected" className="topbar-pill" title="Currently selected post">
                <Crosshair size={14} /> Post {mediaId.slice(-6)}
              </Link>
            )}
            <Link to="/" className="topbar-bell" title={newCount ? `${newCount} new posts detected` : 'Notifications'}>
              <Bell size={17} />
              {newCount > 0 && <span className="bell-badge">{newCount}</span>}
            </Link>
            <Link to="/account" className="topbar-user">
              <span className="user-orb"><User size={14} /></span>
              <span>{connection?.username || email?.split('@')[0] || 'Account'}</span>
            </Link>
          </div>
        </div>
        <div className="page">
          {connection?.status === 'error' && (
            <div className="note err" style={{ marginBottom: 4 }}>
              <TriangleAlert size={18} style={{ flex: 'none' }} />
              <span>Your Instagram connection needs attention: {connection.last_error || 'the token stopped working'}. <Link to="/account"><b>Reconnect</b></Link></span>
            </div>
          )}
          {connection?.status === 'active' && !connection.last_synced_at && (
            <div className="note info" style={{ marginBottom: 4 }}>Connected. Syncing your posts, insights and comments… this page fills in automatically.</div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
}
