import { useState } from 'react';
import { Layers, Play } from 'lucide-react';
import Img from './Img';

export default function PostMedia({ post, className = '' }) {
  const [vidFail, setVidFail] = useState(false);
  const type = post?.media_type;
  const showVideo = type === 'VIDEO' && post?.media_url && !vidFail;
  return (
    <div className={`pm ${className}`}>
      {showVideo ? (
        <video src={post.media_url} muted playsInline preload="metadata" onError={() => setVidFail(true)} />
      ) : (
        <Img src={type === 'VIDEO' ? null : post?.media_url} seed={post?.media_id || 'post'} w={640} h={640} alt="Instagram post" />
      )}
      {type === 'VIDEO' && <span className="pm-badge"><Play size={12} /> Reel</span>}
      {type === 'CAROUSEL_ALBUM' && <span className="pm-badge"><Layers size={12} /> Carousel</span>}
    </div>
  );
}

export const Thumb = ({ post }) => (
  <div className="thumb"><PostMedia post={post} /></div>
);
