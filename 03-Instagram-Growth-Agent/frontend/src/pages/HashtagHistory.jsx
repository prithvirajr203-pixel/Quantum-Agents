import { Hash } from 'lucide-react';
import { api } from '../api';
import { Skeleton } from '../components/Bits';
import { useAsync } from '../utils';

export default function HashtagHistory() {
  const { data, loading } = useAsync(api.hashtagPerformance, []);
  return (
    <div className="card">
      <div className="card-head"><div><h3>Your hashtag performance history</h3><p>Measured from your own {data?.posts_analyzed ?? '…'} posts. {data?.note}</p></div></div>
      {loading && <Skeleton h={120} />}
      {data && !data.hashtags.length && <p style={{ color: 'var(--muted)' }}>No hashtags found in your synced captions yet.</p>}
      {data?.hashtags?.length > 0 && (
        <div className="table-wrap"><table className="t">
          <thead><tr><th>Hashtag</th><th className="num">Posts</th><th className="num">Avg interactions</th><th className="num">Avg likes</th><th className="num">Avg engagement rate</th><th /></tr></thead>
          <tbody>{data.hashtags.map((h) => (
            <tr key={h.tag}><td><span className="metric-name"><Hash size={14} />{h.tag}</span></td><td className="num">{h.posts}</td><td className="num">{h.avg_interactions}</td><td className="num">{h.avg_likes}</td>
              <td className="num">{h.avg_engagement_rate === null ? 'Not available' : `${h.avg_engagement_rate}%`}</td>
              <td>{h.small_sample && <span className="pill">small sample</span>}</td></tr>
          ))}</tbody></table></div>
      )}
    </div>
  );
}