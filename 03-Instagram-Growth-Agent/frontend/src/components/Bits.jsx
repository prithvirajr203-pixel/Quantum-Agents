import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { brandText, fmtNum } from '../utils';
import Img from './Img';

export function Delta({ change, pct }) {
  if (change === null || change === undefined) return <span className="delta flat">—</span>;
  const cls = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  return (
    <span className={`delta ${cls}`}>
      <Icon size={14} />
      {change > 0 ? '+' : ''}{fmtNum(change)}
      {pct !== null && pct !== undefined && <em>({pct > 0 ? '+' : ''}{pct}%)</em>}
    </span>
  );
}

const STATUS = {
  queued: ['Queued', 'queued'], running: ['Running', 'running'],
  PENDING_HUMAN_APPROVAL: ['Pending human approval', 'pending'], APPROVED: ['Approved', 'approved'],
  REJECTED: ['Rejected', 'rejected'], failed: ['Failed', 'failed'],
};
export function StatusPill({ status }) {
  const [label, cls] = STATUS[status] || [status || '—', ''];
  return <span className={`pill ${cls}`}><i className="dot" />{label}</span>;
}

export function Markdown({ children }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{ table: ({ node, ...p }) => <div className="md-table"><table {...p} /></div> }}
      >
        {brandText(children || '')}
      </ReactMarkdown>
    </div>
  );
}

export function Empty({ seed = 'yge-empty', title, children }) {
  return (
    <div className="card empty">
      <div className="em-img"><Img seed={seed} w={440} h={280} alt="" /></div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export const Skeleton = ({ h = 120 }) => <div className="skeleton" style={{ height: h }} />;
export const ErrorNote = ({ msg }) => msg ? <div className="note err">{msg}</div> : null;
